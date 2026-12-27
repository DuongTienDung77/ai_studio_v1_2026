import type { StudioConfig, UploadedFile, Preset, EditorAspectRatio, HairStyleToggles } from '../types';

const STORAGE_KEY = 'han-phong-ai-gemini-key';
const TEXT_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const IMAGE_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const IMAGE_MODEL = 'gemini-nano-banana-3';

type GeminiPart = { text?: string; inlineData?: { mimeType: string; data: string } };
type InteractionBlock = { type?: string; data?: string; mime_type?: string; text?: string };
type Interaction = { id?: string; status?: string; error?: { message?: string }; output_image?: InteractionBlock; output?: InteractionBlock[]; steps?: Array<{ content?: InteractionBlock[]; summary?: InteractionBlock[] }> };

function getApiKey(): string {
  const key = localStorage.getItem(STORAGE_KEY)?.trim();
  if (!key) throw new Error('Chưa có Gemini API key. Hãy mở tab Hàn Phong AI Fashion và lưu key dùng chung trước.');
  return key;
}
function base64FromDataUrl(dataUrl: string): string { const comma = dataUrl.indexOf(','); if (comma < 0) throw new Error('Dữ liệu ảnh không hợp lệ.'); return dataUrl.slice(comma + 1); }
function mimeFromDataUrl(dataUrl: string, fallback = 'image/png'): string { return dataUrl.match(/^data:([^;]+);/)?.[1] || fallback; }
function inline(file: UploadedFile): GeminiPart { return { inlineData: { mimeType: file.mimeType || mimeFromDataUrl(file.dataUrl), data: base64FromDataUrl(file.dataUrl) } }; }
function normalizeError(status: number, message: string): Error {
  if (status === 401 || status === 403) return new Error(`Gemini API key không hợp lệ hoặc chưa được cấp quyền: ${message}`);
  if (status === 429) return new Error(`Gemini đã từ chối vì vượt quota/rate limit. Kiểm tra billing và giới hạn tại https://ai.google.dev/gemini-api/docs/rate-limits. Chi tiết: ${message}`);
  return new Error(message || `Gemini API error (${status})`);
}
async function jsonResponse(response: Response): Promise<any> { const data = await response.json().catch(() => ({})); if (!response.ok) throw normalizeError(response.status, data?.error?.message || data?.message || `Request failed with status ${response.status}`); return data; }
async function generateText(parts: GeminiPart[], systemPrompt?: string): Promise<string> {
  const response = await fetch(TEXT_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': getApiKey() }, body: JSON.stringify({ contents: [{ role: 'user', parts: systemPrompt ? [{ text: systemPrompt }, ...parts] : parts }] }) });
  const data = await jsonResponse(response);
  return data?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || '').join(' ').trim() || '';
}
function imageBlock(interaction: Interaction): InteractionBlock | undefined { const blocks = [interaction.output_image, ...(interaction.output || []), ...(interaction.steps || []).flatMap((step) => [...(step.content || []), ...(step.summary || [])])]; return blocks.find((block) => block?.type === 'image' && block.data); }
async function waitForInteraction(id: string, key: string, initial: Interaction): Promise<Interaction> {
  let result = initial;
  for (let attempt = 0; attempt < 120 && result.status === 'in_progress'; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 1000));
    const response = await fetch(`${IMAGE_ENDPOINT}/${encodeURIComponent(id)}`, { headers: { 'x-goog-api-key': key } });
    result = await response.json().catch(() => ({}));
    if (!response.ok) throw normalizeError(response.status, result?.error?.message || 'Không thể lấy kết quả Gemini.');
  }
  return result;
}
async function generateImageFromPrompt(prompt: string, files: UploadedFile[] = [], aspectRatio?: string): Promise<string> {
  const key = getApiKey();
  const response = await fetch(IMAGE_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ model: IMAGE_MODEL, input: [{ type: 'text', text: prompt }, ...files.map((file) => ({ type: 'image', data: base64FromDataUrl(file.dataUrl), mime_type: file.mimeType || mimeFromDataUrl(file.dataUrl) }))], response_format: { type: 'image', mime_type: 'image/png', ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}), image_size: '1K' } }) });
  let interaction = await jsonResponse(response) as Interaction;
  if (interaction.status === 'in_progress' && interaction.id) interaction = await waitForInteraction(interaction.id, key, interaction);
  if (interaction.status === 'failed') throw new Error(interaction.error?.message || 'Gemini không hoàn tất yêu cầu tạo ảnh.');
  const image = imageBlock(interaction);
  if (!image?.data) throw new Error('Gemini không trả về ảnh. Hãy thử lại với ảnh tham chiếu hoặc model khác.');
  return `data:${image.mime_type || 'image/png'};base64,${image.data}`;
}

export async function analyzeImage(file: UploadedFile): Promise<string> { return generateText([inline(file)], 'Bạn là chuyên gia phân tích ảnh cho studio sáng tạo. Hãy trả lời bằng tiếng Việt và đúng cấu trúc:\nCATEGORY: [một loại: Lingerie/Underwear, Swimwear, Activewear, Formalwear, Casualwear, Outerwear, Accessory, Other]\nDESCRIPTION: [mô tả chi tiết nội dung, bố cục, phong cách, chủ thể và môi trường]'); }
export async function generateImage(config: StudioConfig, images: { characterImages: UploadedFile[]; sketchImages: UploadedFile[]; contextImage: UploadedFile | null }): Promise<string> {
  const prompt = `Tạo một hình ảnh thời trang photorealistic chất lượng cao. Bảo toàn tuyệt đối khuôn mặt, nhận dạng và cơ thể của nhân vật tham chiếu. Kết hợp trang phục/phong cách từ ảnh phác thảo, đặt nhân vật trong bối cảnh được mô tả. Tỷ lệ chính xác: ${config.aspectRatio}. Định dạng mong muốn: ${config.outputFormat}.\nMô tả nhân vật: ${config.characterDescription}\nMô tả phong cách: ${config.sketchDescription}\nBối cảnh: ${config.contextDescription}\nChỉ dẫn chung: ${config.generalInstructions}\nPositive prompt: ${config.positivePrompt}\nNegative prompt: ${config.negativePrompt}`;
  return generateImageFromPrompt(prompt, [...images.characterImages, ...images.sketchImages, ...(images.contextImage ? [images.contextImage] : [])], config.aspectRatio === 'Auto' ? undefined : config.aspectRatio);
}
function toUploadedFile(dataUrl: string, name: string): UploadedFile { return { name, dataUrl, mimeType: mimeFromDataUrl(dataUrl) }; }
export async function applyPostProcessing(originalImageUrl: string, preset: Preset, config: StudioConfig): Promise<string> { return generateImageFromPrompt(`Tái tạo lại ảnh theo concept sau nhưng giữ nguyên danh tính, khuôn mặt và cơ thể. Base style: ${config.positivePrompt}\nArt direction: ${preset.prompt}\nTránh: ${config.negativePrompt}, ${preset.negative_prompt}`, [toUploadedFile(originalImageUrl, 'original')], config.aspectRatio === 'Auto' ? undefined : config.aspectRatio); }
export async function cropPortrait(originalImageUrl: string): Promise<string> { return generateImageFromPrompt('Cắt và tái bố cục ảnh thành chân dung headshot dọc tỷ lệ 3:4, giữ nguyên người, khuôn mặt, quần áo, nền và ánh sáng; chỉ crop và nâng chi tiết tự nhiên.', [toUploadedFile(originalImageUrl, 'portrait')], '3:4'); }
export async function applyCameraAngle(originalImageUrl: string, anglePrompt: string): Promise<string> { return generateImageFromPrompt(`Giữ nguyên danh tính và trang phục, tái tạo ảnh với góc máy sau: ${anglePrompt}.`, [toUploadedFile(originalImageUrl, 'camera-angle')]); }
export async function extractItem(file: UploadedFile, description: string, style: 'Trải phẳng' | 'Treo trên móc' | 'Manocanh Vô hình'): Promise<string> { return generateImageFromPrompt(`Tách riêng vật phẩm thời trang trong ảnh. Mô tả: ${description}. Trình bày theo kiểu: ${style}. Nền sạch, không người, không watermark, giữ đúng màu và chất liệu.`, [file], '1:1'); }
export async function describeImageContext(file: UploadedFile): Promise<string> { return generateText([inline(file)], 'Mô tả bối cảnh, ánh sáng, góc máy, màu sắc và các chi tiết môi trường trong ảnh bằng tiếng Việt để dùng làm prompt tạo ảnh.'); }
export async function processInpainting(imageFile: UploadedFile, prompt: string, maskDataUrl: string | null): Promise<string> { return generateImageFromPrompt(`Chỉnh sửa/inpaint ảnh theo yêu cầu: ${prompt}. Chỉ thay đổi vùng được chỉ định, giữ nguyên phần còn lại.`, [imageFile, ...(maskDataUrl ? [toUploadedFile(maskDataUrl, 'mask')] : [])]); }
export async function enhanceImage(file: UploadedFile, prompt: string): Promise<string> { return generateImageFromPrompt(`Nâng cấp ảnh chuyên nghiệp. Giữ nguyên nội dung và danh tính. Mục tiêu: ${prompt}. Tăng chi tiết tự nhiên, giảm nhiễu, cân màu và ánh sáng chân thực.`, [file]); }
export async function editImageWithPrompt(file: UploadedFile, prompt: string, accessoryFiles: UploadedFile[], aspectRatio: EditorAspectRatio): Promise<string> { return generateImageFromPrompt(`Chỉnh sửa ảnh theo yêu cầu: ${prompt}. ${aspectRatio === 'Auto' ? 'Giữ tỷ lệ gốc.' : `Tỷ lệ đầu ra ${aspectRatio}.`}`, [file, ...accessoryFiles], aspectRatio === 'Auto' ? undefined : aspectRatio); }
export async function changeHairStyle(refImage: UploadedFile, hairRefImage: UploadedFile | null, hairPreset: string, hairColor: string, generalPrompt: string, toggles: HairStyleToggles, intensity: number): Promise<string> { return generateImageFromPrompt(`Thay đổi kiểu tóc cho nhân vật, giữ nguyên khuôn mặt và nhận dạng. Kiểu tóc: ${hairPreset}. Màu tóc: ${hairColor}. Cường độ: ${intensity}/100. Yêu cầu: ${generalPrompt}. Giữ nền: ${toggles.keepBackground}; làm sạch tóc con: ${toggles.cleanFlyaway}; tăng bóng: ${toggles.boostHairGloss}; khớp cân bằng trắng: ${toggles.whiteBalanceMatch}; blend mềm: ${toggles.softEdgeBlend}.`, [refImage, ...(hairRefImage ? [hairRefImage] : [])]); }
