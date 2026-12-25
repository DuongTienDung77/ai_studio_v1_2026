export const CHARACTER_ATLAS_BASE = 'https://cdn.jsdelivr.net/gh/anhao/ai-pose-gallery-zh@main/';
const CHARACTER_MANIFEST_URL = 'https://raw.githubusercontent.com/anhao/ai-pose-gallery-zh/main/data/character-zh.json';
export const CHARACTER_GALLERY_URL = 'https://ai-pose-gallery.anhao.app/characters';

export type CharacterAtlasItem = {
  id: string;
  name: string;
  gender: string;
  age: string;
  height: string;
  artStyle: string;
  category: string;
  hairstyle: string;
  outfitTitle: string;
  tags: string[];
  outfitSummary: string;
  palette: string[];
  thumbUrl: string;
  fullUrl: string;
};

type RawCharacterManifest = Array<Record<string, unknown>>;

function rawText(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

function rawList(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export const CHARACTER_CATEGORY_LABELS: Record<string, string> = {
  '纯欲辣妹': 'Quyến rũ gợi cảm',
  '泳装度假': 'Đồ bơi · nghỉ dưỡng',
  '甜美少女': 'Dịu dàng ngọt ngào',
  '礼服派对': 'Váy dạ hội · tiệc',
  '国风雅韵': 'Cổ điển Hoa phục',
  '都市职场': 'Công sở đô thị',
  '街头潮酷': 'Đường phố cá tính',
  '甜美哥特': 'Ngọt ngào gothic',
  '幻想立绘': 'Fantasy minh họa',
  '法式复古': 'Pháp cổ điển',
  '日韩日常': 'Hằng ngày J/K',
  '学院制服': 'Đồng phục học đường',
  '运动休闲': 'Thể thao năng động',
};

export const CHARACTER_ARTSTYLE_LABELS: Record<string, string> = {
  '写实': 'Thực tế',
  '二次元': 'Anime (2D)',
};

export const CHARACTER_GENDER_LABELS: Record<string, string> = {
  '女': 'Nữ',
  '男': 'Nam',
};

export function characterCategoryLabel(category: string): string {
  return CHARACTER_CATEGORY_LABELS[category] ?? category;
}

export async function loadCharacterAtlas(): Promise<CharacterAtlasItem[]> {
  const response = await fetch(CHARACTER_MANIFEST_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Character Atlas manifest returned ${response.status}`);
  const manifest = (await response.json()) as RawCharacterManifest;
  if (!Array.isArray(manifest)) throw new Error('Character Atlas has no character records.');

  return manifest
    .map((record) => {
      const id = rawText(record, 'id');
      const thumb = rawText(record, '缩略图');
      const full = rawText(record, '原图');
      return {
        id,
        name: rawText(record, '姓名'),
        gender: rawText(record, '性别'),
        age: rawText(record, '年龄'),
        height: rawText(record, '身高'),
        artStyle: rawText(record, '画风'),
        category: rawText(record, '分类'),
        hairstyle: rawText(record, '发型'),
        outfitTitle: rawText(record, '标题'),
        tags: rawList(record, '标签'),
        outfitSummary: rawText(record, '穿搭摘要'),
        palette: rawList(record, '色卡'),
        thumbUrl: new URL(thumb, CHARACTER_ATLAS_BASE).toString(),
        fullUrl: new URL(full, CHARACTER_ATLAS_BASE).toString(),
      } satisfies CharacterAtlasItem;
    })
    .filter((item) => item.id && item.fullUrl);
}

export async function loadCharacterReference(url: string): Promise<Blob> {
  const response = await fetch(url, {
    mode: 'cors',
    cache: 'force-cache',
    headers: { Accept: 'image/webp,image/png,image/jpeg' },
  });
  if (!response.ok) throw new Error(`Unable to load the character reference (${response.status}).`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('The character reference did not return an image.');
  return blob;
}

export function buildCharacterStyleNote(character: CharacterAtlasItem): string {
  const parts = [
    `category: ${characterCategoryLabel(character.category)} (${character.category})`,
    `art style: ${character.artStyle}`,
    `hairstyle: ${character.hairstyle}`,
    `outfit: ${character.outfitTitle}`,
    `outfit detail: ${character.outfitSummary}`,
    `color palette: ${character.palette.join(', ')}`,
    `tags: ${character.tags.join(', ')}`,
  ];
  return parts.join(' · ');
}

export type UiLanguage = 'vi' | 'en' | 'ko';

const CHARACTER_PROMPT_SUGGESTIONS: Record<string, Record<UiLanguage, string[]>> = {
  '纯欲辣妹': {
    vi: ['Studio nền kem ấm, ánh sáng mềm viền tóc, khí chất gợi cảm tinh tế', 'Phòng khách sạn tối giản, rèm voan hắt nắng sớm, mood buổi sáng lười biếng', 'Ánh đèn vàng mờ, góc máy cận, tông màu da ấm tuyệt đẹp'],
    en: ['Warm cream studio, soft rim light, subtly alluring attitude', 'Minimal hotel room, sheer curtains in morning light, lazy-morning mood', 'Dim golden lamps, closer crop, warm flattering skin tones'],
    ko: ['따뜻한 크림색 스튜디오, 부드러운 림라이트, 은은히 매혹적인 무드', '미니멀한 호텔 룸, 아침 햇살에 스며드는 쉬어 커튼, 느긋한 아침 무드', '은은한 황금빛 조명, 가까운 크롭, 따뜻한 피부톤'],
  },
  '泳装度假': {
    vi: ['Bãi biển cát trắng, nước biển trong xanh, nắng chiều vàng như mật', 'Hồ bơi vô cực lúc hoàng hôn, mặt nước phản chiếu tông cam hồng', 'Khu resort nhiệt đới, cây dừa, gió nhẹ làm bồng bềnh mái tóc'],
    en: ['White-sand beach, crystal turquoise water, honey-golden sunset', 'Infinity pool at dusk, pink-orange light reflected on the water', 'Tropical resort, palm trees, gentle breeze lifting the hair'],
    ko: ['백사장, 투명한 에메랄드빛 바다, 꿀빛 노을', '석양의 인피니티 풀, 물에 비친 핑크 오렌지빛', '열대 리조트, 야자수, 머리결을 살랑이는 바람'],
  },
  '甜美少女': {
    vi: ['Quán cà phê pastel sáng, cửa kính đón nắng ngày, cảm giác ngọt ngào sạch sẽ', 'Nền mint pastel, bóng đổ mềm, tinh khôi như ảnh lookbook', 'Vườn hoa mùa xuân, váy trắng pastel, nắng dịu xuyên qua tán lá'],
    en: ['Bright pastel café, daylight through big windows, sweet clean mood', 'Mint pastel backdrop, soft shadows, catalog-fresh look', 'Spring garden, pastel white dress, gentle light through leaves'],
    ko: ['파스텔톤 카페, 넓은 창으로 들어오는 자연광, 산뜻하고 달콤한 무드', '민트 파스텔 배경, 부드러운 그림자, 룩북처럼 깨끗한 느낌', '봄 정원, 파스텔 화이트 원피스, 잎 사이로 비치는 부드러운 빛'],
  },
  '礼服派对': {
    vi: ['Sảnh khách sạn sang trọng, đèn chùm vàng, ánh sáng quý phái', 'Bữa tiệc buổi tối, bokeh đèn vàng lung linh phía sau', 'Bậc thang đại sảnh, váy dạ hội bồng bềnh, ánh sáng kịch tính'],
    en: ['Grand hotel lobby, golden chandeliers, luxurious glow', 'Evening gala, sparkling golden bokeh behind', 'Grand staircase, flowing gown, dramatic lighting'],
    ko: ['고급 호텔 로비, 황금 샹들리에, 우아한 빛', '야간 갈라 행사, 배경에 반짝이는 황금 보케', '웅장한 계단, 우아하게 흘러내리는 드레스, 극적인 조명'],
  },
  '国风雅韵': {
    vi: ['Cổ trấn Trung Hoa, mái ngói xám, đèn lồng đỏ, sương sớm mờ nhẹ', 'Đình viện cổ, cành đào nở hoa, ánh sáng dịu mát mẻ', 'Cầu đá cổ vòm qua mặt hồ tĩnh lặng, không khí thơ mộng'],
    en: ['Ancient Chinese town, grey tiled roofs, red lanterns, thin morning mist', 'Classical courtyard, blooming peach branches, cool soft light', 'Stone arch bridge over a still lake, poetic reflective mood'],
    ko: ['중국 고풍의 마을, 회색 기와, 붉은 등롱, 옅은 아침 안개', '고전 정원, 활짝 핀 복숭아 꽃, 시원하고 부드러운 빛', '고요한 호수 위 돌 아치교, 시적인 반영 무드'],
  },
  '都市职场': {
    vi: ['Tòa tháp văn phòng kính, ánh sáng giật cấp hiện đại, dáng vóc chuyên nghiệp', 'Trung tâm thành phố giờ vàng, kính phản chiếu phố, khí chất tự tin', 'Hành lang văn phòng rộng, ánh sáng trắng sạch, vest may đo chuẩn chỉnh'],
    en: ['Glass office tower, modern directional light, polished poise', 'Downtown at golden hour, city reflections, confident air', 'Spacious office corridor, crisp white light, tailored suit'],
    ko: ['유리 오피스 타워, 모던한 방향 조명, 세련된 자태', '골든아워 도심, 유리에 비친 도시, 자신감 있는 무드', '넓은 오피스 복도, 깨끗한 화이트 조명, 테일러드 수트'],
  },
  '街头潮酷': {
    vi: ['Tường graffiti rực màu, đèn neon đêm, khí chất đường phố cá tính', 'Đại lộ đô thị về đêm, vệt đèn xe kéo dài, dáng đứng ngầu', 'Góc phố Tokyo, biển hiệu neon, tương phản điện ảnh mạnh'],
    en: ['Colorful graffiti wall, night neon, street-cool attitude', 'City boulevard at night, long car-light trails, edgy stance', 'Tokyo street corner, neon signage, strong cinematic contrast'],
    ko: ['알록달록 그래피티 벽, 야간 네온, 힙한 스트릿 무드', '밤의 도심 대로, 길게 이어진 불빛 궤적, 시크한 자세', '도쿄 거리 모퉁이, 네온 간판, 강한 시네마틱 대비'],
  },
  '甜美哥特': {
    vi: ['Không gian gothic tối màu, nến và hoa hồng đen, viền sáng tím nhạt', 'Cổng vòm trang trí cầu kỳ, sương trắng mỏng, mood ngọt ngào u tối', 'Nhà thờ cổ kính, ánh sáng cửa sổ màu chiếu xuống, lụa đen mềm'],
    en: ['Dark gothic interior, candles and black roses, pale violet rim light', 'Ornate archway, thin white mist, dark-sweet mood', 'Old cathedral, colored window light falling in, soft black silk'],
    ko: ['다크 고딕 인테리어, 촛불과 검은 장미, 연보라 림라이트', '화려한 아치, 옅은 하얀 안개, 다크스위트 무드', '오래된 성당, 스테인드글라스 빛, 부드러운 검은 실크'],
  },
  '幻想立绘': {
    vi: ['Rừng cổ tích phát sáng, đom đóm ánh vàng, khí quyển fantasy', 'Lâu đài trên mây, tia sáng thần thánh, tông lạnh kỳ ảo', 'Phép thuật nguyên tố, hạt ánh sáng bay quanh, chi tiết tinh xảo'],
    en: ['Glowing fairy forest, golden fireflies, fantasy atmosphere', 'Castle above the clouds, divine light rays, cool ethereal tones', 'Elemental magic, floating light particles, intricate details'],
    ko: ['빛나는 요정 숲, 황금빛 반딧불, 판타지 분위기', '구름 위 성, 신성한 빛줄기, 차가운 몽환 톤', '원소 마법, 떠다니는 빛 입자, 정교한 디테일'],
  },
  '法式复古': {
    vi: ['Quán Paris cổ điển, cửa sổ xanh dương, bàn gỗ và tách cà phê, tông film nhạt', 'Công viên châu Âu mùa thu, áo dạ ấm áp, ánh sáng thơ mộng', 'Cầu thang kiểu Haussmann, gương cổ, sàn gỗ, chất retro tinh tế'],
    en: ['Classic Parisian café, blue windows, wooden table, muted film tones', 'European park in autumn, warm wool coat, poetic light', 'Haussmann staircase, vintage mirror, wooden parquet, subtle retro'],
    ko: ['클래식 파리 카페, 푸른 창문, 원목 테이블, 은은한 필름 톤', '가을 유럽 공원, 따뜻한 울 코트, 시적인 빛', '오스만식 계단, 빈티지 거울, 원목 마루, 은은한 레트로'],
  },
  '日韩日常': {
    vi: ['Phố Nhật mưa lất phất, cửa hàng tiện lợi sáng đèn, mood film Nhật', 'Quán cà phê Seoul, ánh sáng cửa sổ, phong cách daily thanh lịch', 'Khu chung cư buổi tối, đèn phòng ấm, cảm giác đời thường gần gũi'],
    en: ['Tokyo street in light rain, glowing convenience store, Japanese film mood', 'Seoul café, window light, neat everyday styling', 'Apartment block at night, warm room lights, cozy slice-of-life feel'],
    ko: ['비 오는 도쿄 거리, 불빛 나는 편의점, 일본 필름 무드', '서울 카페, 창가 자연광, 깔끔한 데일리 스타일', '밤의 아파트, 따뜻한 방 불빛, 아늑한 일상 무드'],
  },
  '学院制服': {
    vi: ['Sân trường sau giờ học, nắng cam hoàng hôn, bóng cây dài', 'Hành lang lớp học, nắng xuyên cửa sổ, tinh khôi tuổi học trò', 'Thư viện trường cũ, kệ gỗ và vệt sáng bụi, mood thanh xuân điện ảnh'],
    en: ['Schoolyard after class, warm sunset light, long tree shadows', 'Classroom corridor, sunlight through windows, youthful fresh look', 'Old school library, wooden shelves and dust beams, coming-of-age mood'],
    ko: ['방과 후 운동장, 따뜻한 석양, 길게 늘어진 나무 그림자', '교실 복도, 창으로 스며드는 햇살, 청순한 학생 무드', '오래된 학교 도서관, 원목 책장과 빛 먼지, 청춘 시네마 무드'],
  },
  '运动休闲': {
    vi: ['Sân tennis ngoài trời, nắng sáng trong trẻo, năng lượng thể thao', 'Phòng gym tối giản đèn neon, dáng vóc săn chắc, mãnh lực tập trung', 'Đường chạy ven biển sớm mai, gió mát, bước chạy năng động'],
    en: ['Outdoor tennis court, crisp morning light, sporty energy', 'Minimal gym with neon light, athletic focus and drive', 'Seaside running track at dawn, fresh breeze, dynamic stride'],
    ko: ['야외 테니스 코트, 맑은 아침 빛, 스포티한 에너지', '미니멀 헬스장 네온 조명, 집중된 운동 열정', '새벽 바닷가 러닝 트랙, 산들바람, 다이내믹한 질주'],
  },
};

const GENERAL_PROMPT_SUGGESTIONS: Record<UiLanguage, string[]> = {
  vi: ['Nền studio kem ấm, ánh sáng mềm, bố cục từ đầu đến chân', 'Nắng giờ vàng, bóng đổ dài, mood editorial tạp chí', 'Phố đêm ánh neon, tương phản nhẹ, khí chất mát mẻ'],
  en: ['Warm cream studio backdrop, soft light, head-to-toe composition', 'Golden-hour sunlight, long shadows, magazine editorial mood', 'Neon-lit street at night, gentle contrast, cool attitude'],
  ko: ['따뜻한 크림 스튜디오 배경, 부드러운 조명, 전신 구도', '골든아워 햇살, 긴 그림자, 매거진 에디토리얼 무드', '네온이 켜진 밤거리, 적당한 대비, 쿨한 태도'],
};

export function characterPromptSuggestions(category: string, lang: UiLanguage): string[] {
  const byCategory = category ? CHARACTER_PROMPT_SUGGESTIONS[category]?.[lang] : undefined;
  return byCategory ?? GENERAL_PROMPT_SUGGESTIONS[lang];
}
