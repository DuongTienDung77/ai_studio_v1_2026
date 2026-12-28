export type InlineImage = { data: string; mimeType: string };

export const IMAGE_MODELS = [
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3', note: 'Latest · multi-reference' },
  { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1', note: 'High quality · multi-reference' },
  { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image', note: 'Highest fidelity · advanced styling' },
  { id: 'gemini-3.1-flash-lite-image', label: 'Gemini Flash Lite Image', note: 'Fast · fewer image references' },
] as const;

export type GenerateImageArgs = {
  apiKey: string;
  model: string;
  aspectRatio: string;
  // Mức chất lượng xin từ API: '2K' hoặc '4K' (mức 8K phóng to phía client).
  imageSize?: '1K' | '2K' | '4K';
  identity: InlineImage;
  outfits: InlineImage[];
  pose: InlineImage;
  character?: InlineImage;
  characterNote?: string;
  extraNote?: string;
};

type ContentBlock = { type?: string; data?: string; mime_type?: string; text?: string };
type Interaction = {
  id?: string;
  status?: string;
  error?: { message?: string };
  output_image?: ContentBlock;
  output?: ContentBlock[];
  steps?: Array<{ content?: ContentBlock[]; summary?: ContentBlock[] }>;
};

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

function imageFromInteraction(interaction: Interaction): ContentBlock | undefined {
  const blocks = [
    interaction.output_image,
    ...(interaction.output ?? []),
    ...(interaction.steps ?? []).flatMap((step) => [...(step.content ?? []), ...(step.summary ?? [])]),
  ];
  return blocks.find((block) => block?.type === 'image' && block.data);
}

async function readResponse(response: Response): Promise<Interaction> {
  return response.json().catch(() => ({})) as Promise<Interaction>;
}

function apiError(response: Response, interaction: Interaction): Error {
  const message = interaction.error?.message || `Gemini API error (${response.status})`;
  if (response.status === 401 || response.status === 403) {
    return new Error(`Gemini API key không hợp lệ hoặc chưa được cấp quyền: ${message}`);
  }
  if (response.status === 429) {
    return new Error(`Gemini đã từ chối vì vượt quota/rate limit của model này. Kiểm tra billing và giới hạn tại https://ai.google.dev/gemini-api/docs/rate-limits. Chi tiết: ${message}`);
  }
  return new Error(message);
}

async function waitForCompletion(id: string, apiKey: string, initial: Interaction): Promise<Interaction> {
  let result = initial;
  for (let attempt = 0; attempt < 120 && result.status === 'in_progress'; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 1000));
    const response = await fetch(`${ENDPOINT}/${encodeURIComponent(id)}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    result = await readResponse(response);
    if (!response.ok) throw apiError(response, result);
  }
  return result;
}

export async function generateFashionImage(args: GenerateImageArgs): Promise<string> {
  const imageBlock = (image: InlineImage) => ({ type: 'image', data: image.data, mime_type: image.mimeType });
  const imageInputs = [
    { type: 'text', text: 'REFERENCE IMAGE 1 — IDENTITY / FACE. Preserve this person exactly.' },
    imageBlock(args.identity),
    { type: 'text', text: `REFERENCE IMAGE${args.outfits.length > 1 ? 'S' : ''} — GARMENT AND ACCESSORY${args.outfits.length > 1 ? ' REFERENCES' : ' REFERENCE'}. Use these only for clothing and styling.` },
    ...args.outfits.map(imageBlock),
    ...(args.character ? [
      { type: 'text', text: 'REFERENCE IMAGE — CHARACTER STYLE CARD. Reproduce this character\'s complete outfit, hairstyle, accessories, footwear and color mood faithfully. Do NOT copy this character\'s face or identity: the face always comes from REFERENCE IMAGE 1. If garment references above are also provided, merge them coherently with this character styling.' },
      imageBlock(args.character),
    ] : []),
    { type: 'text', text: 'REFERENCE IMAGE — POSE ONLY. Follow the mannequin body stance, limb placement, and camera angle. Do not copy the mannequin, watermark, labels, or background.' },
    imageBlock(args.pose),
  ];

  const prompt = [
    'Create exactly ONE photorealistic, premium fashion lookbook photograph of a clearly adult fashion model.',
    'REFERENCE PRIORITY: the labeled identity image is the sole identity reference; preserve the same face, recognizable facial features, skin tone, and hair. The labeled garment images are clothing/accessory references: faithfully reproduce their visible colors, materials, silhouettes, patterns, and accessories, combining them into one coherent complete outfit. The labeled pose image controls body stance, limb placement, and camera angle only.',
    'Keep the model fully clothed in a tasteful, non-sexual fashion-catalog pose. Natural human anatomy, realistic fabric, editorial studio lighting, clean neutral background, head-to-toe composition, crisp details, no extra people, no text or logos.',
    args.characterNote ? 'Character style brief (Chinese source text — interpret it visually, do not render the text): ' + args.characterNote : '',
    `Image aspect ratio: ${args.aspectRatio}.`,
    args.extraNote?.trim() ? `Additional art direction from the user: ${args.extraNote.trim()}` : '',
  ].filter(Boolean).join('\n\n');

  const buildBody = (imageSize: string) => JSON.stringify({
    model: args.model,
    input: [
      { type: 'text', text: prompt },
      ...imageInputs,
    ],
    response_format: {
      type: 'image',
      mime_type: 'image/jpeg',
      aspect_ratio: args.aspectRatio,
      image_size: imageSize,
    },
  });

  const post = (body: string) => fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': args.apiKey,
    },
    body,
  });

  const requestedSize = args.imageSize ?? '1K';
  let response = await post(buildBody(requestedSize));
  let interaction = await readResponse(response);
  if (!response.ok && response.status === 400 && requestedSize !== '1K') {
    // Một số model không hỗ trợ 2K/4K — thử lại ở mức 1K rồi phóng to phía client.
    response = await post(buildBody('1K'));
    interaction = await readResponse(response);
  }
  if (!response.ok) {
    throw apiError(response, interaction);
  }
  if (interaction.status === 'in_progress' && interaction.id) {
    interaction = await waitForCompletion(interaction.id, args.apiKey, interaction);
  }
  if (interaction.status === 'failed') {
    throw new Error(interaction.error?.message || 'Gemini could not complete this image request.');
  }

  const image = imageFromInteraction(interaction);
  if (!image?.data) {
    const text = (interaction.steps ?? []).flatMap((step) => step.content ?? []).map((part) => part.text).filter(Boolean).join(' ').trim();
    throw new Error(text || 'Gemini finished without returning an image. Try another model or reference photo.');
  }

  const raw = atob(image.data);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return URL.createObjectURL(new Blob([bytes], { type: image.mime_type || 'image/jpeg' }));
}
