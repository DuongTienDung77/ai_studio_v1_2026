import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  CloudUpload,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileImage,
  ImagePlus,
  Loader2,
  LockKeyhole,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { generateFashionImage, IMAGE_MODELS } from './gemini';
import AiStudioApp from './ai-studio/AiStudioApp';
import PhotoStudioApp from './photo-studio/PhotoStudioApp';
import InstallAppButton from './InstallAppButton';
import { loadPoseAtlas, loadPoseReference, POSE_ATLAS_BASE, type PoseAtlasItem } from './pose-atlas';
import { buildCharacterStyleNote, characterCategoryLabel, characterPromptSuggestions, loadCharacterAtlas, loadCharacterReference, CHARACTER_GALLERY_URL, type CharacterAtlasItem } from './character-atlas';
import { MAX_BATCH_POSES, MAX_OUTFIT_IMAGES, toggleSelection, validateImage } from './selection';
import { compressToInlineImage } from './image-utils';
import { downloadImageAtTier } from './image-export';
import { EXPORT_TIERS, TIER_LONG_EDGE, type ExportTier } from './resolution-presets';

type Language = 'vi' | 'en' | 'ko';
type LocalImage = { id: string; file: File; url: string };
type ResultItem = {
  id: string;
  pose: PoseAtlasItem;
  shot: number;
  status: 'working' | 'done' | 'error';
  url?: string;
  error?: string;
};
type SeriesFilter = 'all' | 'full_std' | 'upper';
type AngleFilter = 'all' | 'front' | 'diagonal' | 'side' | 'high' | 'low';

const copy = {
  vi: {
    topLabel: 'STUDIO TẠO ẢNH THỜI TRANG',
    season: 'BỘ SƯU TẬP 01 · 2026',
    headline: 'Tạo nên một',
    headlineAccent: 'dáng hình riêng.',
    subtitle: 'Một gương mặt. Bộ đồ bạn chọn. Những tư thế truyền cảm hứng.',
    stepFace: 'Khuôn mặt mẫu',
    faceHint: 'Tải một ảnh chân dung rõ mặt để giữ nhận diện xuyên suốt bộ ảnh.',
    addFace: 'Chọn ảnh khuôn mặt',
    replace: 'Thay ảnh',
    remove: 'Xóa',
    stepOutfit: 'Trang phục & phụ kiện',
    outfitHint: 'Thêm nhiều ảnh sản phẩm — Gemini sẽ kết hợp thành một bộ phối hoàn chỉnh.',
    addOutfits: 'Thêm ảnh',
    addMore: 'Thêm ảnh khác',
    maxOutfits: 'Tối đa 6 ảnh cho mỗi lần tạo',
    stepPoses: 'Chọn tư thế',
    poseHint: 'Chọn nhiều tư thế để tạo một bộ ảnh trong cùng một lượt.',
    searchPoses: 'Tìm mã pose hoặc mô tả tiếng Anh…',
    allSeries: 'Tất cả dáng',
    fullBody: 'Toàn thân',
    upperBody: 'Thân trên',
    allAngles: 'Mọi góc',
    showMore: 'Tải thêm tư thế',
    selected: 'đã chọn',
    selectionLimit: 'Tối đa 6 tư thế mỗi lượt',
    poseLoading: 'Đang tải thư viện tư thế…',
    poseError: 'Chưa tải được thư viện. Kiểm tra kết nối rồi thử lại.',
    noPoseMatch: 'Không tìm thấy tư thế phù hợp.',
    poseAttribution: 'Thư viện tư thế bởi',
    poseSourceNote: 'Ảnh tham chiếu được tải trực tiếp từ nguồn chính thức.',
    stepCharacters: 'Kho nhân vật',
    characterHint: 'Chọn một nhân vật mẫu — Gemini sẽ dùng trang phục, kiểu tóc và bảng màu của nhân vật thay cho ảnh đồ tự tải. Chọn tối đa 1 nhân vật mỗi lượt.',
    characterOptional: 'Tuỳ chọn · tối đa 1 nhân vật',
    searchCharacters: 'Tìm theo tên, danh mục, phong cách…',
    allCategories: 'Mọi danh mục',
    characterLoading: 'Đang tải kho nhân vật…',
    characterError: 'Chưa tải được kho nhân vật. Kiểm tra kết nối rồi thử lại.',
    noCharacterMatch: 'Không tìm thấy nhân vật phù hợp.',
    showMoreCharacters: 'Tải thêm nhân vật',
    characterAttribution: 'Kho nhân vật bởi',
    characterSourceNote: 'Ảnh nhân vật tải trực tiếp từ nguồn chính thức.',
    suggestionsTitle: 'Gợi ý bối cảnh — bấm để thêm vào ghi chú tạo ảnh',
    output: 'KHUNG HÌNH SÁNG TẠO',
    resultTitle: 'Ảnh kết quả',
    resultSubtitle: 'Mỗi tư thế tạo ra một ảnh riêng.',
    currentLook: 'BỘ ẢNH CỦA BẠN',
    emptyTitle: 'Lookbook bắt đầu từ đây',
    emptyBody: 'Chọn khuôn mặt, bộ trang phục và tư thế — AI sẽ dựng thành ảnh thời trang.',
    referenceOnly: 'XEM TRƯỚC TƯ THẾ',
    angle: 'GÓC',
    generating: 'Đang tạo',
    waiting: 'Đang chờ',
    done: 'Hoàn tất',
    failed: 'Chưa tạo được',
    download: 'Tải ảnh',
    generationCount: 'ảnh dự kiến',
    create: 'Tạo bộ ảnh',
    creating: 'Đang xử lý…',
    chooseModel: 'Mô hình Gemini',
    aspect: 'Tỷ lệ ảnh',
    exportRes: 'Độ phân giải xuất',
    tierFallback: 'Máy không đủ bộ nhớ cho mức này — đã tải bản gốc.',
    shotsLabel: 'Ảnh mỗi tư thế',
    saveSettings: 'Lưu bộ cài đặt',
    settingsSavedToast: 'Đã lưu bộ cài đặt trên thiết bị này',
    settingsNote: 'Ảnh đã tải lên không nằm trong bộ cài đặt.',
    artDirection: 'Ghi chú tạo ảnh',
    artDirectionHint: 'Ví dụ: phông studio màu kem, ánh sáng mềm…',
    imageDisclosure: 'Ảnh sẽ được gửi trực tiếp đến Google Gemini để tạo kết quả.',
    keyReady: 'API key đã lưu',
    keyMissing: 'Thêm Gemini API key',
    manageKey: 'Quản lý key',
    apiTitle: 'Gemini API key',
    apiExplainer: 'Key chỉ được lưu trong bộ nhớ cục bộ của trình duyệt này và chỉ gửi thẳng tới Google Gemini. Không tải lên máy chủ Hàn Phong AI.',
    apiInput: 'Dán API key của bạn',
    showKey: 'Hiện key',
    hideKey: 'Ẩn key',
    saveKey: 'Lưu key trên thiết bị này',
    deleteKey: 'Xóa key đã lưu',
    cancel: 'Đóng',
    localSecurity: 'Không chia sẻ thiết bị nếu bạn đã lưu key.',
    needKey: 'Hãy thêm Gemini API key trước khi tạo ảnh.',
    needFace: 'Vui lòng tải ảnh khuôn mặt mẫu.',
    needOutfit: 'Vui lòng tải ít nhất một ảnh trang phục/phụ kiện, hoặc chọn một nhân vật mẫu ở kho nhân vật.',
    needPose: 'Vui lòng chọn ít nhất một tư thế.',
    invalidImage: 'Chỉ chấp nhận ảnh PNG, JPG hoặc WebP.',
    largeImage: 'Mỗi ảnh cần dưới 8 MB để gửi ổn định.',
    moreThanSix: 'Tối đa 6 ảnh trang phục/phụ kiện.',
    sourceLabel: 'NGUỒN THAM CHIẾU',
    privacy: 'Ảnh đầu vào không lưu trên app. Kết quả chỉ giữ trong phiên này.',
    creator: 'Tạo bởi Dương Tiến Dũng',
    phone: '0917 939 111',
    coffee: 'Mời cà phê: MB Bank 0917939111',
    copied: 'Đã sao chép số MB Bank',
    copyright: 'Hình pose © RuiC PoseAtlas · POSE-DB-01. Không đóng gói lại ảnh nguồn.',
    errorPrefix: 'Gemini báo lỗi',
    loadingTag: 'ĐANG TẢI',
    image: 'ẢNH',
    select: 'Chọn',
    about: 'Hàn Phong AI · Fashion Studio',
  },
  en: {
    topLabel: 'AI FASHION IMAGE STUDIO',
    season: 'COLLECTION 01 · 2026',
    headline: 'Shape a look',
    headlineAccent: 'that feels yours.',
    subtitle: 'One face. Your garments. Poses worth remembering.',
    stepFace: 'Model identity',
    faceHint: 'Upload a clear face photo to keep the same identity across the set.',
    addFace: 'Choose a face photo',
    replace: 'Replace',
    remove: 'Remove',
    stepOutfit: 'Garments & accessories',
    outfitHint: 'Add multiple product references. Gemini will style them into one look.',
    addOutfits: 'Add photos',
    addMore: 'Add another',
    maxOutfits: 'Up to 6 reference images per look',
    stepPoses: 'Choose poses',
    poseHint: 'Select several poses to create a mini lookbook in one batch.',
    searchPoses: 'Search pose ID or English description…',
    allSeries: 'All silhouettes',
    fullBody: 'Full body',
    upperBody: 'Upper body',
    allAngles: 'All angles',
    showMore: 'Load more poses',
    selected: 'selected',
    selectionLimit: 'Up to 6 poses per batch',
    poseLoading: 'Loading pose library…',
    poseError: 'Could not load the pose library. Check your connection and retry.',
    noPoseMatch: 'No matching poses.',
    poseAttribution: 'Pose library by',
    poseSourceNote: 'Reference images load directly from the official source.',
    stepCharacters: 'Character library',
    characterHint: 'Pick one character card — Gemini will use its outfit, hairstyle and color palette instead of uploaded garment photos. Up to 1 character per batch.',
    characterOptional: 'Optional · pick up to 1',
    searchCharacters: 'Search by name, category, style…',
    allCategories: 'All categories',
    characterLoading: 'Loading character library…',
    characterError: 'Could not load the character library. Check your connection and retry.',
    noCharacterMatch: 'No matching characters.',
    showMoreCharacters: 'Load more characters',
    characterAttribution: 'Character library by',
    characterSourceNote: 'Character images load directly from the official source.',
    suggestionsTitle: 'Scene ideas — tap to add to the creative note',
    output: 'CREATIVE OUTPUT',
    resultTitle: 'Your results',
    resultSubtitle: 'Each selected pose becomes its own image.',
    currentLook: 'YOUR LOOKBOOK',
    emptyTitle: 'Your lookbook starts here',
    emptyBody: 'Choose a face, an outfit, and a pose. Gemini will bring the styling together.',
    referenceOnly: 'POSE PREVIEW',
    angle: 'ANGLE',
    generating: 'Creating',
    waiting: 'Queued',
    done: 'Complete',
    failed: 'Could not create',
    download: 'Download',
    generationCount: 'images in this batch',
    create: 'Create lookbook',
    creating: 'Creating…',
    chooseModel: 'Gemini model',
    aspect: 'Image ratio',
    exportRes: 'Export resolution',
    tierFallback: 'Not enough memory for this tier — saved the original instead.',
    shotsLabel: 'Shots per pose',
    saveSettings: 'Save this setup',
    settingsSavedToast: 'Setup saved on this device',
    settingsNote: 'Uploaded photos are not part of the saved setup.',
    artDirection: 'Creative direction',
    artDirectionHint: 'For example: warm cream studio, soft light…',
    imageDisclosure: 'Images are sent directly to Google Gemini for generation.',
    keyReady: 'API key saved',
    keyMissing: 'Add Gemini API key',
    manageKey: 'Manage key',
    apiTitle: 'Gemini API key',
    apiExplainer: 'Your key stays in this browser’s local storage and is sent directly to Google Gemini. It is never uploaded to Hàn Phong AI servers.',
    apiInput: 'Paste your API key',
    showKey: 'Show key',
    hideKey: 'Hide key',
    saveKey: 'Save on this device',
    deleteKey: 'Delete saved key',
    cancel: 'Close',
    localSecurity: 'Avoid saving your key on a shared device.',
    needKey: 'Add your Gemini API key before creating images.',
    needFace: 'Upload a model face photo first.',
    needOutfit: 'Upload at least one garment/accessory photo, or pick a character card from the library.',
    needPose: 'Select at least one pose.',
    invalidImage: 'Only PNG, JPG, or WebP images are supported.',
    largeImage: 'Each image must be under 8 MB for reliable upload.',
    moreThanSix: 'Up to 6 garment/accessory photos are allowed.',
    sourceLabel: 'IMAGE SOURCES',
    privacy: 'Input photos are not saved by the app. Results last for this session only.',
    creator: 'Created by Dương Tiến Dũng',
    phone: '0917 939 111',
    coffee: 'Buy the author a coffee',
    copied: 'MB Bank number copied',
    copyright: 'Pose images © RuiC PoseAtlas · POSE-DB-01. Source images are not bundled.',
    errorPrefix: 'Gemini error',
    loadingTag: 'LOADING',
    image: 'IMAGE',
    select: 'Select',
    about: 'Hàn Phong AI · Fashion Studio',
  },
  ko: {
    topLabel: 'AI 패션 이미지 스튜디오',
    season: '컬렉션 01 · 2026',
    headline: '나만의 룩을',
    headlineAccent: '완성해 보세요.',
    subtitle: '한 사람의 얼굴. 원하는 의상. 기억에 남는 포즈.',
    stepFace: '모델 얼굴',
    faceHint: '여러 이미지에서 같은 얼굴을 유지할 수 있도록 선명한 사진을 올려 주세요.',
    addFace: '얼굴 사진 선택',
    replace: '교체',
    remove: '삭제',
    stepOutfit: '의상 및 액세서리',
    outfitHint: '여러 상품 사진을 추가하면 Gemini가 하나의 룩으로 조합합니다.',
    addOutfits: '사진 추가',
    addMore: '사진 더 추가',
    maxOutfits: '한 번에 최대 6장 참조',
    stepPoses: '포즈 선택',
    poseHint: '여러 포즈를 선택해 한 번에 룩북 이미지를 만드세요.',
    searchPoses: '포즈 번호 또는 영어 설명 검색…',
    allSeries: '모든 실루엣',
    fullBody: '전신',
    upperBody: '상반신',
    allAngles: '모든 각도',
    showMore: '포즈 더 보기',
    selected: '선택됨',
    selectionLimit: '한 번에 최대 6개 포즈',
    poseLoading: '포즈 라이브러리 불러오는 중…',
    poseError: '포즈 라이브러리를 불러올 수 없습니다. 연결을 확인하고 다시 시도하세요.',
    noPoseMatch: '조건에 맞는 포즈가 없습니다.',
    poseAttribution: '포즈 라이브러리:',
    poseSourceNote: '이미지는 공식 출처에서 직접 불러옵니다.',
    stepCharacters: '캐릭터 라이브러리',
    characterHint: '캐릭터 카드 1개를 선택하면 Gemini가 해당 의상·헤어스타일·컬러를 사용합니다. 선택 사항이며 한 번에 1개만 선택할 수 있습니다.',
    characterOptional: '선택 사항 · 1개',
    searchCharacters: '이름, 카테고리, 스타일 검색…',
    allCategories: '모든 카테고리',
    characterLoading: '캐릭터 라이브러리 불러오는 중…',
    characterError: '캐릭터 라이브러리를 불러올 수 없습니다. 연결을 확인하고 다시 시도하세요.',
    noCharacterMatch: '조건에 맞는 캐릭터가 없습니다.',
    showMoreCharacters: '캐릭터 더 보기',
    characterAttribution: '캐릭터 라이브러리:',
    characterSourceNote: '캐릭터 이미지는 공식 출처에서 직접 불러옵니다.',
    suggestionsTitle: '장면 추천 — 연출 메모에 추가하려면 누르세요',
    output: '크리에이티브 결과',
    resultTitle: '생성 결과',
    resultSubtitle: '선택한 포즈마다 이미지 한 장을 만듭니다.',
    currentLook: '나의 룩북',
    emptyTitle: '여기서 룩북을 시작하세요',
    emptyBody: '얼굴, 의상, 포즈를 선택하면 Gemini가 패션 이미지를 만듭니다.',
    referenceOnly: '포즈 미리보기',
    angle: '각도',
    generating: '생성 중',
    waiting: '대기 중',
    done: '완료',
    failed: '생성 실패',
    download: '다운로드',
    generationCount: '예상 이미지',
    create: '룩북 만들기',
    creating: '생성 중…',
    chooseModel: 'Gemini 모델',
    aspect: '이미지 비율',
    exportRes: '내보내기 해상도',
    tierFallback: '이 수준에는 메모리가 부족하여 원본을 저장했습니다.',
    shotsLabel: '포즈당 이미지 수',
    saveSettings: '설정 저장',
    settingsSavedToast: '이 기기에 설정을 저장했습니다',
    settingsNote: '업로드한 사진은 설정에 저장되지 않습니다.',
    artDirection: '추가 연출 메모',
    artDirectionHint: '예: 따뜻한 크림색 스튜디오, 부드러운 조명…',
    imageDisclosure: '이미지는 생성을 위해 Google Gemini로 직접 전송됩니다.',
    keyReady: 'API 키 저장됨',
    keyMissing: 'Gemini API 키 추가',
    manageKey: '키 관리',
    apiTitle: 'Gemini API 키',
    apiExplainer: '키는 이 브라우저의 로컬 저장소에만 저장되며 Google Gemini로 직접 전송됩니다. Hàn Phong AI 서버에는 업로드되지 않습니다.',
    apiInput: 'API 키를 붙여 넣으세요',
    showKey: '키 표시',
    hideKey: '키 숨기기',
    saveKey: '이 기기에 저장',
    deleteKey: '저장된 키 삭제',
    cancel: '닫기',
    localSecurity: '공용 기기에는 키를 저장하지 마세요.',
    needKey: '이미지를 만들기 전에 Gemini API 키를 추가하세요.',
    needFace: '모델 얼굴 사진을 업로드해 주세요.',
    needOutfit: '의상/액세서리 사진을 업로드하거나 캐릭터 카드를 선택하세요.',
    needPose: '포즈를 하나 이상 선택하세요.',
    invalidImage: 'PNG, JPG, WebP 이미지만 지원합니다.',
    largeImage: '안정적인 업로드를 위해 이미지당 8MB 이하여야 합니다.',
    moreThanSix: '의상/액세서리 이미지는 최대 6장입니다.',
    sourceLabel: '이미지 출처',
    privacy: '입력 이미지는 앱에 저장되지 않습니다. 결과는 현재 세션에서만 유지됩니다.',
    creator: '제작: Dương Tiến Dũng',
    phone: '0917 939 111',
    coffee: '제작자에게 커피 보내기',
    copied: 'MB Bank 번호를 복사했습니다',
    copyright: '포즈 이미지 © RuiC PoseAtlas · POSE-DB-01. 원본 이미지는 앱에 포함되지 않습니다.',
    errorPrefix: 'Gemini 오류',
    loadingTag: '불러오는 중',
    image: '이미지',
    select: '선택',
    about: 'Hàn Phong AI · Fashion Studio',
  },
} as const;

const STORAGE_KEY = 'han-phong-ai-gemini-key';
const LANGUAGE_KEY = 'han-phong-ai-language';
const SESSION_KEY = 'han-phong-ai-saved-setup';
const ANGLES: AngleFilter[] = ['front', 'diagonal', 'side', 'high', 'low'];

function angleLabel(angle: string, lang: Language) {
  const labels: Record<string, Record<Language, string>> = {
    front: { vi: 'Chính diện', en: 'Front', ko: '정면' },
    diagonal: { vi: '3/4', en: 'Three-quarter', ko: '사선' },
    side: { vi: 'Nghiêng', en: 'Side', ko: '측면' },
    high: { vi: 'Góc cao', en: 'High', ko: '하이 앵글' },
    low: { vi: 'Góc thấp', en: 'Low', ko: '로우 앵글' },
    custom: { vi: 'Tư thế riêng', en: 'Custom pose', ko: '사용자 포즈' },
  };
  return labels[angle]?.[lang] ?? angle;
}

function seriesLabel(series: string, lang: Language) {
  if (series === 'upper') return copy[lang].upperBody;
  return copy[lang].fullBody;
}

type SavedSetup = {
  model?: string;
  aspect?: string;
  tier?: string;
  shots?: number;
  artDirection?: string;
  poseIds?: string[];
  characterId?: string;
  characterCategory?: string;
};

function readSavedSetup(): SavedSetup | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSetup;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function resultFilename(result: ResultItem): string {
  return `han-phong-ai-${result.pose.poseCode}-${result.pose.angle}${result.shot > 1 ? `-${result.shot}` : ''}.jpg`;
}

export default function App() {
  const [activeAppTab, setActiveAppTab] = useState<'fashion' | 'ai-studio' | 'photo'>(() => {
    if (window.location.hash === '#ai-studio') return 'ai-studio';
    if (window.location.hash === '#photo') return 'photo';
    return 'fashion';
  });
  function switchAppTab(tab: 'fashion' | 'ai-studio' | 'photo') {
    setActiveAppTab(tab);
    window.history.replaceState(null, '', tab === 'ai-studio' ? '#ai-studio' : tab === 'photo' ? '#photo' : '#top');
  }
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return saved === 'en' || saved === 'ko' ? saved : 'vi';
  });
  const t = copy[language];
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(STORAGE_KEY) ?? '');
  const [draftKey, setDraftKey] = useState('');
  const [keyVisible, setKeyVisible] = useState(false);
  const [keyDialog, setKeyDialog] = useState(false);
  const [face, setFace] = useState<LocalImage | null>(null);
  const [outfits, setOutfits] = useState<LocalImage[]>([]);
  const [catalog, setCatalog] = useState<PoseAtlasItem[]>([]);
  const [customPoses, setCustomPoses] = useState<PoseAtlasItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [seriesFilter, setSeriesFilter] = useState<SeriesFilter>('all');
  const [angleFilter, setAngleFilter] = useState<AngleFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedPoseIds, setSelectedPoseIds] = useState<string[]>(() => {
    const saved = readSavedSetup()?.poseIds;
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  });
  const [characters, setCharacters] = useState<CharacterAtlasItem[]>([]);
  const [characterLoading, setCharacterLoading] = useState(true);
  const [characterError, setCharacterError] = useState(false);
  const [characterQuery, setCharacterQuery] = useState('');
  const [characterCategory, setCharacterCategory] = useState(() => readSavedSetup()?.characterCategory || 'all');
  const [selectedCharacterId, setSelectedCharacterId] = useState(() => readSavedSetup()?.characterId ?? '');
  const [visibleCharacterCount, setVisibleCharacterCount] = useState(24);
  const [visibleCount, setVisibleCount] = useState(24);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [running, setRunning] = useState(false);
  const [activePoseId, setActivePoseId] = useState('');
  const [model, setModel] = useState<string>(() => {
    const saved = readSavedSetup()?.model;
    return saved && IMAGE_MODELS.some((option) => option.id === saved) ? saved : IMAGE_MODELS[0].id;
  });
  const [aspect, setAspect] = useState(() => {
    const saved = readSavedSetup()?.aspect;
    return saved && ['3:4', '2:3', '4:5', '1:1'].includes(saved) ? saved : '3:4';
  });
  const [shotsPerPose, setShotsPerPose] = useState(() => {
    const saved = readSavedSetup()?.shots;
    return typeof saved === 'number' && Number.isInteger(saved) && saved >= 1 && saved <= 4 ? saved : 1;
  });
  const [exportTier, setExportTier] = useState<ExportTier>(() => {
    const saved = readSavedSetup()?.tier;
    return saved === '4K' || saved === '8K' ? saved : '2K';
  });
  const [artDirection, setArtDirection] = useState(() => readSavedSetup()?.artDirection ?? '');
  const [notice, setNotice] = useState('');
  const [toast, setToast] = useState('');
  const urlsRef = useRef<string[]>([]);
  const faceInputRef = useRef<HTMLInputElement>(null);
  const outfitInputRef = useRef<HTMLInputElement>(null);
  const poseInputRef = useRef<HTMLInputElement>(null);
  const previousCatalogScroll = useRef<HTMLDivElement>(null);
  const characterScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem(LANGUAGE_KEY, language);
  }, [language]);

  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    loadPoseAtlas()
      .then((items) => {
        if (!active) return;
        setCatalog(items);
        setSelectedPoseIds((current) => {
          const valid = current.filter((id) => items.some((pose) => pose.id === id));
          return valid.length ? valid : items[0] ? [items[0].id] : [];
        });
        setCatalogError(false);
      })
      .catch(() => {
        if (active) setCatalogError(true);
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setCharacterLoading(true);
    loadCharacterAtlas()
      .then((items) => {
        if (!active) return;
        setCharacters(items);
        setCharacterError(false);
        setCharacterCategory((current) => current === 'all' || items.some((item) => item.category === current) ? current : 'all');
      })
      .catch(() => {
        if (active) setCharacterError(true);
      })
      .finally(() => {
        if (active) setCharacterLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => () => { urlsRef.current.forEach((url) => URL.revokeObjectURL(url)); }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const allPoses = useMemo(() => [...customPoses, ...catalog], [customPoses, catalog]);

  const selectedPoses = useMemo(
    () => selectedPoseIds.map((id) => allPoses.find((pose) => pose.id === id)).filter((pose): pose is PoseAtlasItem => Boolean(pose)),
    [allPoses, selectedPoseIds],
  );

  const filteredPoses = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return allPoses.filter((pose) => {
      const seriesMatch = pose.isCustom || seriesFilter === 'all' || pose.series === seriesFilter;
      const angleMatch = pose.isCustom || angleFilter === 'all' || pose.angle === angleFilter;
      const textMatch = !normalized || `${pose.poseCode} ${pose.name} ${pose.category} ${pose.series}`.toLowerCase().includes(normalized);
      return seriesMatch && angleMatch && textMatch;
    });
  }, [allPoses, seriesFilter, angleFilter, query]);

  const visiblePoses = filteredPoses.slice(0, visibleCount);
  const keySaved = Boolean(apiKey);

  const characterCategories = useMemo(() => Array.from(new Set(characters.map((item) => item.category))), [characters]);

  const filteredCharacters = useMemo(() => {
    const normalized = characterQuery.trim().toLowerCase();
    return characters.filter((character) => {
      const categoryMatch = characterCategory === 'all' || character.category === characterCategory;
      const haystack = [character.id, character.name, character.gender, character.artStyle, character.category, character.hairstyle, character.outfitTitle, character.outfitSummary, character.tags.join(' ')].join(' ').toLowerCase();
      const textMatch = !normalized || haystack.includes(normalized);
      return categoryMatch && textMatch;
    });
  }, [characters, characterCategory, characterQuery]);

  const visibleCharacters = filteredCharacters.slice(0, visibleCharacterCount);

  const selectedCharacter = useMemo(
    () => characters.find((character) => character.id === selectedCharacterId) ?? null,
    [characters, selectedCharacterId],
  );

  const activeSuggestions = useMemo(() => {
    const category = selectedCharacter?.category ?? (characterCategory !== 'all' ? characterCategory : '');
    return characterPromptSuggestions(category, language);
  }, [selectedCharacter, characterCategory, language]);

  function registerFile(file: File): LocalImage | null {
    const validationError = validateImage(file.type, file.size);
    if (validationError) {
      setToast(validationError === 'unsupported-format' ? t.invalidImage : t.largeImage);
      return null;
    }
    const url = URL.createObjectURL(file);
    urlsRef.current.push(url);
    return { id: `${file.name}-${crypto.randomUUID()}`, file, url };
  }

  function addFace(files: FileList | null) {
    if (!files?.[0]) return;
    const image = registerFile(files[0]);
    if (!image) return;
    if (face) URL.revokeObjectURL(face.url);
    setFace(image);
    setNotice('');
  }

  function addOutfits(files: FileList | null) {
    if (!files?.length) return;
    const available = MAX_OUTFIT_IMAGES - outfits.length;
    if (available <= 0) { setToast(t.moreThanSix); return; }
    const accepted = Array.from(files).slice(0, available).map(registerFile).filter((item): item is LocalImage => Boolean(item));
    setOutfits((current) => [...current, ...accepted]);
    if (Array.from(files).length > available) setToast(t.moreThanSix);
    setNotice('');
  }

  function addCustomPoses(files: FileList | null) {
    if (!files?.length) return;
    const available = MAX_BATCH_POSES - selectedPoseIds.length;
    if (available <= 0) { setToast(t.selectionLimit); return; }
    const accepted = Array.from(files).slice(0, available).map(registerFile).filter((item): item is LocalImage => Boolean(item));
    const created = accepted.map((image) => ({
      id: `custom-${image.id}`,
      poseCode: 'CUSTOM',
      series: 'full_std' as const,
      angle: 'custom',
      name: image.file.name,
      category: 'custom',
      thumbUrl: image.url,
      fullUrl: image.url,
      isCustom: true,
    }));
    setCustomPoses((current) => [...created, ...current]);
    setSelectedPoseIds((current) => [...current, ...created.map((pose) => pose.id)].slice(0, MAX_BATCH_POSES));
    setNotice('');
    if (Array.from(files).length > available) setToast(t.selectionLimit);
  }

  function removeOutfit(id: string) {
    setOutfits((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed) URL.revokeObjectURL(removed.url);
      return current.filter((item) => item.id !== id);
    });
  }

  function togglePose(poseId: string) {
    setSelectedPoseIds((current) => {
      const result = toggleSelection(current, poseId, MAX_BATCH_POSES);
      if (result.limitReached) setToast(t.selectionLimit);
      return result.selected;
    });
    setNotice('');
  }

  function toggleCharacter(characterId: string) {
    setSelectedCharacterId((current) => current === characterId ? '' : characterId);
    setNotice('');
  }

  function resetCharacterPage() {
    setVisibleCharacterCount(24);
    characterScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function saveKey() {
    const next = draftKey.trim();
    if (!next) { localStorage.removeItem(STORAGE_KEY); setApiKey(''); setKeyDialog(false); return; }
    localStorage.setItem(STORAGE_KEY, next);
    setApiKey(next);
    setKeyDialog(false);
    setToast(t.keyReady);
  }

  function deleteKey() {
    localStorage.removeItem(STORAGE_KEY);
    setApiKey('');
    setDraftKey('');
    setKeyDialog(false);
    setToast(t.deleteKey);
  }

  function saveSetup() {
    const setup: SavedSetup = {
      model,
      aspect,
      tier: exportTier,
      shots: shotsPerPose,
      artDirection,
      poseIds: selectedPoseIds,
      characterId: selectedCharacterId,
      characterCategory,
    };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(setup));
      setToast(t.settingsSavedToast);
    } catch {
      // Storage full or unavailable — keep the session working without persistence.
    }
  }

  function applySuggestion(text: string) {
    setArtDirection((current) => {
      const trimmed = current.trim();
      if (trimmed.toLowerCase().includes(text.toLowerCase())) return current;
      const joined = trimmed ? `${trimmed}, ${text}` : text;
      return joined.slice(0, 400);
    });
  }

  async function handleGenerate() {
    if (!apiKey) {
      setNotice(t.needKey);
      setDraftKey('');
      setKeyDialog(true);
      return;
    }
    if (!face) { setNotice(t.needFace); return; }
    if (!outfits.length && !selectedCharacter) { setNotice(t.needOutfit); return; }
    if (!selectedPoses.length) { setNotice(t.needPose); return; }
    if (running) return;

    const batch = selectedPoses;
    const batchId = `${Date.now()}`;
    const queued: ResultItem[] = batch.flatMap((pose, index) => Array.from({ length: shotsPerPose }, (_, shot) => ({ id: `${batchId}-${index}-${shot}`, pose, shot: shot + 1, status: 'working' as const })));
    setResults((current) => [...queued, ...current].slice(0, Math.max(12, queued.length)));
    setRunning(true);
    setNotice('');

    try {
      const identity = await compressToInlineImage(face.file);
      const outfitImages = await Promise.all(outfits.map((item) => compressToInlineImage(item.file)));
      const characterImage = selectedCharacter
        ? await compressToInlineImage(await loadCharacterReference(selectedCharacter.fullUrl))
        : undefined;
      const characterNote = selectedCharacter ? buildCharacterStyleNote(selectedCharacter) : undefined;
      for (const item of queued) {
        setActivePoseId(item.pose.id);
        try {
          const poseBlob = await loadPoseReference(item.pose.fullUrl);
          const poseImage = await compressToInlineImage(poseBlob);
          const imageUrl = await generateFashionImage({
            apiKey,
            model,
            aspectRatio: aspect,
            // Xin đúng mức từ API; mức 8K xin 4K rồi phóng to phía client.
            imageSize: exportTier === '2K' ? '2K' : '4K',
            identity,
            outfits: outfitImages,
            pose: poseImage,
            character: characterImage,
            characterNote,
            extraNote: artDirection,
          });
          setResults((current) => current.map((result) => result.id === item.id ? { ...result, status: 'done', url: imageUrl } : result));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          setResults((current) => current.map((result) => result.id === item.id ? { ...result, status: 'error', error: message } : result));
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setResults((current) => current.map((result) => queued.some((item) => item.id === result.id) ? { ...result, status: 'error', error: message } : result));
    } finally {
      setActivePoseId('');
      setRunning(false);
    }
  }

  // Tải ảnh ở mức độ phân giải đã chọn (2K/4K/8K) theo công thức chung.
  async function handleTierDownload(url: string | undefined, filename: string) {
    if (!url) return;
    const outcome = await downloadImageAtTier(url, filename, exportTier);
    if (outcome === 'fallback') setToast(t.tierFallback);
  }

  async function copyBank() {
    try {
      await navigator.clipboard.writeText('0917939111');
      setToast(t.copied);
    } catch {
      setToast('0917939111');
    }
  }

  function resetPosePage() {
    setVisibleCount(24);
    previousCatalogScroll.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className={activeAppTab === 'ai-studio' ? 'ai-studio-host' : 'app-shell'}>
      <header className="topbar">
        <a className="brand-lockup" href="#top" aria-label={t.about}>
          <span className="brand-symbol"><img className="brand-logo-img" src="./assets/han-phong-ai-logo.png" alt="Logo Hàn Phong AI" /></span>
          <span className="brand-wordmark"><strong>HÀN PHONG</strong><small>AI FASHION STUDIO</small></span>
        </a>
        <div className="topbar-note"><span className="live-dot" />{t.topLabel}</div>
        <nav className="app-tabs" role="tablist" aria-label="Ứng dụng">
          <button className={activeAppTab === 'fashion' ? 'active' : ''} onClick={() => switchAppTab('fashion')} role="tab" aria-selected={activeAppTab === 'fashion'}>Hàn Phong AI</button>
          <button className={activeAppTab === 'ai-studio' ? 'active' : ''} onClick={() => switchAppTab('ai-studio')} role="tab" aria-selected={activeAppTab === 'ai-studio'}>Ai studio</button>
          <button className={activeAppTab === 'photo' ? 'active' : ''} onClick={() => switchAppTab('photo')} role="tab" aria-selected={activeAppTab === 'photo'}>HP Photo</button>
        </nav>
        <div className="topbar-right">
          <div className="language-switch" aria-label="Language">
            {(['vi', 'en', 'ko'] as const).map((code) => (
              <button key={code} className={language === code ? 'active' : ''} onClick={() => setLanguage(code)} aria-pressed={language === code}>
                {code === 'ko' ? 'KO' : code.toUpperCase()}
              </button>
            ))}
          </div>
          <InstallAppButton />
          <button className={`key-status ${keySaved ? 'is-saved' : ''}`} onClick={() => { setDraftKey(apiKey); setKeyDialog(true); }}>
            <span className="key-led" />
            <span>{keySaved ? t.keyReady : t.keyMissing}</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </header>

      {activeAppTab === 'photo' ? <PhotoStudioApp /> : activeAppTab === 'ai-studio' ? <AiStudioApp /> : <>
      <main id="top" className="studio-page">
        <section className="hero-row">
          <div>
            <p className="eyebrow"><span>{t.season}</span><span className="eyebrow-rule" /></p>
            <h1>{t.headline}<br /><em>{t.headlineAccent}</em></h1>
            <p className="hero-subtitle">{t.subtitle}</p>
          </div>
          <div className="hero-mark" aria-hidden="true"><span>01</span><div className="hero-mark-line" /><small>HPA<br />IMAGE LAB</small></div>
        </section>

        <div className="workspace-grid">
          <div className="input-column">
            <section className="step-card identity-card">
              <div className="section-heading">
                <span className="step-number">01</span>
                <div className="section-copy"><h2>{t.stepFace}</h2><p>{t.faceHint}</p></div>
                <span className="required-tag">01 {t.image}</span>
              </div>
              <div className={`identity-drop ${face ? 'has-image' : ''}`}>
                {face ? <>
                  <div className="face-thumb"><img src={face.url} alt={face.file.name} /></div>
                  <div className="file-meta"><strong>{face.file.name}</strong><span>{(face.file.size / 1024 / 1024).toFixed(1)} MB · {t.stepFace}</span></div>
                  <button className="small-action" onClick={() => faceInputRef.current?.click()}><Upload size={15} />{t.replace}</button>
                  <button className="icon-button subtle" aria-label={t.remove} onClick={() => { URL.revokeObjectURL(face.url); setFace(null); }}><X size={17} /></button>
                </> : <>
                  <div className="upload-icon"><ImagePlus size={22} /></div>
                  <div className="upload-prompt"><strong>{t.addFace}</strong><span>PNG · JPG · WEBP · ≤ 8 MB</span></div>
                  <button className="outline-button" onClick={() => faceInputRef.current?.click()}><Upload size={15} />{t.select}</button>
                </>}
                <input ref={faceInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { addFace(event.target.files); event.currentTarget.value = ''; }} />
              </div>
            </section>

            <section className="step-card outfit-card">
              <div className="section-heading">
                <span className="step-number">02</span>
                <div className="section-copy"><h2>{t.stepOutfit}</h2><p>{t.outfitHint}</p></div>
                <span className="required-tag">{outfits.length}/6 {t.image}</span>
              </div>
              <div className="garment-grid">
                {outfits.map((item, index) => (
                  <div className="garment-tile" key={item.id}>
                    <img src={item.url} alt={item.file.name} />
                    <span className="garment-index">0{index + 1}</span>
                    <button className="tile-remove" aria-label={t.remove} onClick={() => removeOutfit(item.id)}><X size={13} /></button>
                    <span className="tile-caption">{item.file.name}</span>
                  </div>
                ))}
                {outfits.length < MAX_OUTFIT_IMAGES && (
                  <button className="garment-add" onClick={() => outfitInputRef.current?.click()}>
                    <span className="garment-add-icon"><Plus size={19} /></span>
                    <strong>{outfits.length ? t.addMore : t.addOutfits}</strong>
                    <small>{outfits.length ? `${MAX_OUTFIT_IMAGES - outfits.length} ${t.selected}` : 'PNG · JPG · WEBP'}</small>
                  </button>
                )}
              </div>
              <input ref={outfitInputRef} className="hidden-input" type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(event) => { addOutfits(event.target.files); event.currentTarget.value = ''; }} />
              <div className="micro-note"><Shirt size={14} />{t.maxOutfits}</div>
            </section>

            <section className="step-card pose-card">
              <div className="section-heading pose-heading">
                <span className="step-number">03</span>
                <div className="section-copy"><h2>{t.stepCharacters}</h2><p>{t.characterHint}</p></div>
                <span className="selected-count"><span>{selectedCharacter ? 1 : 0}</span> {t.selected}</span>
              </div>
              <div className="pose-tools">
                <label className="pose-search"><Search size={16} /><input value={characterQuery} onChange={(event) => { setCharacterQuery(event.target.value); resetCharacterPage(); }} placeholder={t.searchCharacters} /></label>
                <label className="angle-select"><span className="sr-only">{t.allCategories}</span><select value={characterCategory} onChange={(event) => { setCharacterCategory(event.target.value); resetCharacterPage(); }}>
                  <option value="all">{t.allCategories}</option>
                  {characterCategories.map((category) => <option key={category} value={category}>{characterCategoryLabel(category)}</option>)}
                </select><ChevronDown size={14} /></label>
              </div>
              {selectedCharacter && (
                <div className="character-picked">
                  <img src={selectedCharacter.thumbUrl} alt={selectedCharacter.name} />
                  <div className="character-picked-copy"><strong>{selectedCharacter.name}</strong><span>{characterCategoryLabel(selectedCharacter.category)} · {selectedCharacter.outfitTitle}</span></div>
                  <button onClick={() => setSelectedCharacterId('')}><X size={13} />{t.remove}</button>
                </div>
              )}
              {!characterLoading && !characterError && (
                <div className="prompt-chips">
                  <span className="prompt-chips-title">{t.suggestionsTitle}</span>
                  <div className="prompt-chips-row">
                    {activeSuggestions.map((suggestion) => (
                      <button type="button" key={suggestion} className={`prompt-chip ${artDirection.toLowerCase().includes(suggestion.toLowerCase()) ? 'active' : ''}`} onClick={() => applySuggestion(suggestion)}>
                        <Plus size={12} />{suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="pose-grid" ref={characterScrollRef}>
                {characterLoading && <div className="catalog-message"><Loader2 className="spin" size={17} />{t.characterLoading}</div>}
                {characterError && !characterLoading && <div className="catalog-message"><CircleAlert size={17} />{t.characterError}</div>}
                {!characterLoading && !characterError && visibleCharacters.map((character) => {
                  const isSelected = selectedCharacterId === character.id;
                  return (
                    <button type="button" className={`pose-tile ${isSelected ? 'selected' : ''}`} key={character.id} onClick={() => toggleCharacter(character.id)} aria-pressed={isSelected} title={`${character.name} · ${character.outfitTitle}`}>
                      <img src={character.thumbUrl} loading="lazy" alt={`${character.name} — ${character.outfitTitle}`} />
                      <span className="pose-check">{isSelected ? <Check size={13} /> : <Plus size={13} />}</span>
                      <span className="pose-caption"><strong>{character.name}</strong><span>{characterCategoryLabel(character.category)}</span></span>
                    </button>
                  );
                })}
                {!characterLoading && !characterError && visibleCharacters.length === 0 && <div className="catalog-message">{t.noCharacterMatch}</div>}
              </div>
              {!characterLoading && !characterError && filteredCharacters.length > visibleCharacterCount && (
                <button className="load-more" onClick={() => setVisibleCharacterCount((count) => count + 24)}>{t.showMoreCharacters}<ArrowDownToLine size={15} /></button>
              )}
              <div className="micro-note"><Sparkles size={14} />{t.characterOptional}</div>
              <div className="atlas-attribution"><span>{t.characterAttribution} <a href={CHARACTER_GALLERY_URL} target="_blank" rel="noreferrer">AI Pose &amp; Character Atlas <ExternalLink size={11} /></a></span><span>{characters.length.toLocaleString()} · {t.characterSourceNote}</span></div>
            </section>

            <section className="step-card pose-card">
              <div className="section-heading pose-heading">
                <span className="step-number">04</span>
                <div className="section-copy"><h2>{t.stepPoses}</h2><p>{t.poseHint}</p></div>
                <span className="selected-count"><span>{selectedPoseIds.length}</span> {t.selected}</span>
              </div>

              <div className="pose-tools">
                <label className="pose-search"><Search size={16} /><input value={query} onChange={(event) => { setQuery(event.target.value); resetPosePage(); }} placeholder={t.searchPoses} /></label>
                <label className="angle-select"><span className="sr-only">{t.angle}</span><select value={angleFilter} onChange={(event) => { setAngleFilter(event.target.value as AngleFilter); resetPosePage(); }}>
                  <option value="all">{t.allAngles}</option>
                  {ANGLES.map((angle) => <option key={angle} value={angle}>{angleLabel(angle, language)}</option>)}
                </select><ChevronDown size={14} /></label>
              </div>
              <div className="pose-filters" role="group" aria-label={t.stepPoses}>
                {([
                  ['all', t.allSeries],
                  ['full_std', t.fullBody],
                  ['upper', t.upperBody],
                ] as [SeriesFilter, string][]).map(([value, label]) => (
                  <button key={value} className={seriesFilter === value ? 'active' : ''} onClick={() => { setSeriesFilter(value); resetPosePage(); }}>{label}</button>
                ))}
                {selectedPoseIds.length > 0 && <button className="clear-selection" onClick={() => setSelectedPoseIds([])}>{t.remove}</button>}
              </div>

              <div className="custom-pose-upload">
                <input ref={poseInputRef} className="hidden-input" type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(event) => { addCustomPoses(event.target.files); event.currentTarget.value = ''; }} />
                <button className="custom-pose-button" onClick={() => poseInputRef.current?.click()}>
                  <Upload size={15} />
                  <span><strong>Tải ảnh tư thế riêng</strong><small>PNG · JPG · WEBP · tối đa {MAX_BATCH_POSES} tư thế mỗi lượt</small></span>
                </button>
              </div>

              <div className="pose-grid" ref={previousCatalogScroll}>
                {catalogLoading && <div className="catalog-message"><Loader2 className="spin" size={17} />{t.poseLoading}</div>}
                {catalogError && !catalogLoading && <div className="catalog-message"><CircleAlert size={17} />{t.poseError}</div>}
                {!catalogLoading && !catalogError && visiblePoses.map((pose) => {
                  const isSelected = selectedPoseIds.includes(pose.id);
                  return (
                    <button type="button" className={`pose-tile ${pose.isCustom ? 'custom' : ''} ${isSelected ? 'selected' : ''}`} key={pose.id} onClick={() => togglePose(pose.id)} aria-pressed={isSelected} title={`${pose.poseCode} · ${pose.name}`}>
                      <img src={pose.thumbUrl} loading="lazy" alt={`${pose.poseCode} ${angleLabel(pose.angle, language)} pose reference`} />
                      <span className="pose-check">{isSelected ? <Check size={13} /> : <Plus size={13} />}</span>
                      <span className="pose-image-label">{t.referenceOnly}</span>
                      <span className="pose-caption"><strong>{pose.poseCode}</strong><span>{angleLabel(pose.angle, language)}</span></span>
                    </button>
                  );
                })}
                {!catalogLoading && !catalogError && visiblePoses.length === 0 && <div className="catalog-message">{t.noPoseMatch}</div>}
              </div>
              {!catalogLoading && !catalogError && filteredPoses.length > visibleCount && (
                <button className="load-more" onClick={() => setVisibleCount((count) => count + 24)}>{t.showMore}<ArrowDownToLine size={15} /></button>
              )}
              <div className="atlas-attribution"><span>{t.poseAttribution} <a href={POSE_ATLAS_BASE} target="_blank" rel="noreferrer">RuiC PoseAtlas <ExternalLink size={11} /></a></span><span>{catalog.length.toLocaleString()} · {t.poseSourceNote}</span></div>
            </section>
          </div>

          <aside className="output-column">
            <section className="output-panel">
              <div className="output-topline"><span className="output-indicator" /><span>{t.output}</span><span className="output-index">HPA / 01</span></div>
              <div className="output-heading"><div><h2>{t.resultTitle}</h2><p>{t.resultSubtitle}</p></div><span className="results-count">{results.length.toString().padStart(2, '0')}</span></div>

              <div className="result-stage">
                {results.length === 0 ? (
                  <div className="empty-stage">
                    <div className="stage-art">
                      {selectedPoses[0] && <img src={selectedPoses[0].thumbUrl} alt="Selected pose reference preview" />}
                      <div className="stage-corner top-left" /><div className="stage-corner bottom-right" />
                      <span className="stage-serial">LOOK<br />01</span>
                      <span className="stage-reference-tag">{t.referenceOnly}</span>
                    </div>
                    <div className="empty-copy"><Sparkles size={17} /><strong>{t.emptyTitle}</strong><span>{t.emptyBody}</span></div>
                  </div>
                ) : (
                  <div className="results-grid">
                    {results.map((result) => (
                      <article className={`result-card ${result.status}`} key={result.id}>
                        {result.url ? <div className="result-image-wrap"><img src={result.url} alt={`${result.pose.poseCode} fashion result`} />
                          <button type="button" className="download-float" onClick={() => void handleTierDownload(result.url, resultFilename(result))} title={t.download}><ArrowDownToLine size={16} /></button>
                        </div> : <div className="result-placeholder">
                          {result.status === 'working' ? <><Loader2 className="spin" size={24} /><span>{activePoseId === result.pose.id ? t.generating : t.waiting}</span></> : <><CircleAlert size={24} /><span>{t.failed}</span></>}
                        </div>}
                        <div className="result-meta"><div><strong>{result.pose.poseCode}{result.shot > 1 ? ` · #${result.shot}` : ''}</strong><span>{angleLabel(result.pose.angle, language)}</span></div>
                          {result.status === 'done' && result.url && <button type="button" className="download-link" onClick={() => void handleTierDownload(result.url, resultFilename(result))}><ArrowDownToLine size={13} />{t.download}</button>}
                          {result.status === 'error' && <span className="result-error" title={result.error}>{result.error || t.failed}</span>}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {notice && <div className="notice-line"><CircleAlert size={15} /><span>{notice}</span><button aria-label="Dismiss" onClick={() => setNotice('')}><X size={14} /></button></div>}

              <div className="generation-settings">
                <div className="settings-pair">
                  <label className="setting-control"><span>{t.chooseModel}</span><span className="select-wrap"><select value={model} onChange={(event) => setModel(event.target.value)}>
                    {IMAGE_MODELS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
                  </select><ChevronDown size={14} /></span></label>
                  <label className="setting-control ratio-setting"><span>{t.aspect}</span><span className="select-wrap"><select value={aspect} onChange={(event) => setAspect(event.target.value)}>
                    <option value="3:4">3:4</option><option value="2:3">2:3</option><option value="4:5">4:5</option><option value="1:1">1:1</option>
                  </select><ChevronDown size={14} /></span></label>
                  <label className="setting-control ratio-setting"><span>{t.exportRes}</span><span className="select-wrap"><select value={exportTier} onChange={(event) => setExportTier(event.target.value as ExportTier)} aria-label={t.exportRes}>
                    {EXPORT_TIERS.map((tier) => <option key={tier} value={tier}>{tier} · {TIER_LONG_EDGE[tier]}px</option>)}
                  </select><ChevronDown size={14} /></span></label>
                  <label className="setting-control ratio-setting"><span>{t.shotsLabel}</span><span className="select-wrap"><select value={shotsPerPose} onChange={(event) => setShotsPerPose(Number(event.target.value))} aria-label={t.shotsLabel}>
                    <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option>
                  </select><ChevronDown size={14} /></span></label>
                </div>
                <label className="setting-control note-control"><span>{t.artDirection}</span><textarea value={artDirection} onChange={(event) => setArtDirection(event.target.value.slice(0, 400))} placeholder={t.artDirectionHint} rows={2} /></label>
                <div className="save-setup-row">
                  <button type="button" className="save-setup-button" onClick={saveSetup}><Save size={15} />{t.saveSettings}</button>
                  <span className="save-setup-note">{t.settingsNote}</span>
                </div>
                <button className="generate-button" onClick={handleGenerate} disabled={running}>
                  <span className="generate-button-icon">{running ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}</span>
                  <span>{running ? t.creating : t.create}<small>{selectedPoses.length * shotsPerPose} {t.generationCount}</small></span>
                  {!running && <ArrowRight className="generate-arrow" size={18} />}
                </button>
                <p className="privacy-note"><ShieldCheck size={14} /><span>{t.imageDisclosure} {t.privacy}</span></p>
              </div>
              <div className="api-inline"><LockKeyhole size={14} /><span>{keySaved ? t.keyReady : t.keyMissing}</span><button onClick={() => { setDraftKey(apiKey); setKeyDialog(true); }}>{t.manageKey}<ArrowRight size={13} /></button></div>
            </section>

            <section className="source-card">
              <div className="source-card-icon"><FileImage size={17} /></div><div><span>{t.sourceLabel}</span><p>Google Gemini · RuiC PoseAtlas</p></div><span className="source-card-mark">HPA</span>
            </section>
          </aside>
        </div>

        <footer className="app-footer">
          <div className="footer-brand"><span className="footer-mark"><img className="brand-logo-img" src="./assets/han-phong-ai-logo.png" alt="Logo Hàn Phong AI" /></span><span>{t.about}</span></div>
          <div className="footer-center"><span>{t.creator}</span><a href="tel:0917939111">{t.phone}</a><button onClick={copyBank}><Copy size={12} />{t.coffee}</button></div>
          <span className="footer-note">{t.copyright}</span>
        </footer>
      </main>

      {keyDialog && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setKeyDialog(false); }}>
        <section className="key-modal" role="dialog" aria-modal="true" aria-labelledby="api-title">
          <div className="modal-top"><div className="modal-icon"><LockKeyhole size={19} /></div><button className="icon-button" aria-label={t.cancel} onClick={() => setKeyDialog(false)}><X size={18} /></button></div>
          <p className="modal-kicker">HÀN PHONG AI / PERSONAL KEY</p><h2 id="api-title">{t.apiTitle}</h2><p className="modal-description">{t.apiExplainer}</p>
          <label className="key-input-label">{t.apiInput}<span className="key-input-wrap"><input type={keyVisible ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={draftKey} onChange={(event) => setDraftKey(event.target.value)} placeholder="AIza…" onKeyDown={(event) => { if (event.key === 'Enter') saveKey(); }} /><button type="button" aria-label={keyVisible ? t.hideKey : t.showKey} onClick={() => setKeyVisible((value) => !value)}>{keyVisible ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
          <p className="key-local-note"><ShieldCheck size={14} />{t.localSecurity}</p>
          <div className="modal-actions"><button className="save-key-button" onClick={saveKey}><Check size={15} />{t.saveKey}</button>{keySaved && <button className="delete-key-button" onClick={deleteKey}><Trash2 size={15} />{t.deleteKey}</button>}</div>
          <p className="modal-footer-note">{t.imageDisclosure}</p>
        </section>
      </div>}

      {toast && <div className="toast-message"><Check size={15} />{toast}</div>}
      </>}
    </div>
  );
}
