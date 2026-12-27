import { useMemo, useState } from 'react';
import { Check, CircleAlert, Loader2, Plus, Search } from 'lucide-react';
import type { FacePreset, OutfitPreset } from './reference-atlas';

type Language = 'vi' | 'en' | 'ko';

const copy = {
  vi: {
    faceSearch: 'Tìm mã, kiểu tóc hoặc mô tả…', outfitSearch: 'Tìm mã, loại đồ, màu sắc…',
    face: 'Gương mặt', styling: 'Tạo hình', all: 'Tất cả',
    spring: 'Xuân', summer: 'Hè', autumn: 'Thu', winter: 'Đông', lingerie: 'Đồ lót', party: 'Dạ tiệc', swimwear: 'Đồ bơi', sexy: 'Gợi cảm',
    loading: 'Đang tải thư viện mẫu…', error: 'Không tải được thư viện mẫu. Hãy thử lại sau.', none: 'Không tìm thấy mẫu phù hợp.', more: 'Tải thêm mẫu',
    short: 'Tóc ngắn', medium: 'Tóc ngang vai', semilong: 'Tóc ngang lưng', long: 'Tóc dài',
  },
  en: {
    faceSearch: 'Search ID, hair, or style…', outfitSearch: 'Search ID, garment, or color…',
    face: 'Face', styling: 'Styling', all: 'All',
    spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter', lingerie: 'Lingerie', party: 'Party', swimwear: 'Swimwear', sexy: 'Sexy',
    loading: 'Loading sample library…', error: 'Could not load the sample library. Please try again later.', none: 'No matching samples.', more: 'Load more samples',
    short: 'Short hair', medium: 'Medium hair', semilong: 'Semi-long hair', long: 'Long hair',
  },
  ko: {
    faceSearch: 'ID, 헤어 또는 스타일 검색…', outfitSearch: 'ID, 의류 또는 색상 검색…',
    face: '얼굴', styling: '스타일링', all: '전체',
    spring: '봄', summer: '여름', autumn: '가을', winter: '겨울', lingerie: '란제리', party: '파티', swimwear: '수영복', sexy: '섹시',
    loading: '샘플 라이브러리 불러오는 중…', error: '샘플 라이브러리를 불러오지 못했습니다. 나중에 다시 시도하세요.', none: '일치하는 샘플이 없습니다.', more: '샘플 더 보기',
    short: '짧은 머리', medium: '미디엄 헤어', semilong: '세미 롱 헤어', long: '긴 머리',
  },
} as const;

const CATEGORIES = ['spring', 'summer', 'autumn', 'winter', 'lingerie', 'party', 'swimwear', 'sexy'] as const;
const hairName = (hair: string, lang: Language) => copy[lang][hair as keyof typeof copy[Language]] ?? hair;

export function FacePresetPicker({
  items, selectedId, onSelect, language, loading, error,
}: {
  items: FacePreset[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  language: Language;
  loading: boolean;
  error: boolean;
}) {
  const t = copy[language];
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<'face' | 'styling'>('face');
  const [visibleCount, setVisibleCount] = useState(18);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => item.section === section && (!needle || `${item.id} ${item.hair} ${item.style}`.toLowerCase().includes(needle)));
  }, [items, query, section]);
  const visible = filtered.slice(0, visibleCount);

  return (
    <div className="preset-picker">
      <div className="preset-tools">
        <label className="preset-search"><Search size={15} /><input value={query} onChange={(event) => { setQuery(event.target.value); setVisibleCount(18); }} placeholder={t.faceSearch} /></label>
        <div className="preset-filters" role="group" aria-label={t.face}>
          {(['face', 'styling'] as const).map((value) => <button key={value} className={section === value ? 'active' : ''} onClick={() => { setSection(value); setVisibleCount(18); }}>{t[value]}</button>)}
        </div>
      </div>
      {loading && <div className="catalog-message"><Loader2 className="spin" size={17} />{t.loading}</div>}
      {error && !loading && <div className="catalog-message"><CircleAlert size={17} />{t.error}</div>}
      {!loading && !error && filtered.length === 0 && <div className="catalog-message">{t.none}</div>}
      {!loading && !error && filtered.length > 0 && <div className="preset-grid face-preset-grid">
        {visible.map((item) => <button type="button" key={item.id} className={`preset-tile ${selectedId === item.id ? 'selected' : ''}`} onClick={() => onSelect(item.id)} aria-pressed={selectedId === item.id} title={`${item.id} · ${hairName(item.hair, language)}`}>
          <img src={item.thumbUrl} alt={`${t.face} ${item.id}`} loading="lazy" />
          <span className="preset-check">{selectedId === item.id ? <Check size={13} /> : <Plus size={13} />}</span>
          <span className="preset-caption"><strong>{item.id}</strong><small>{hairName(item.hair, language)}</small></span>
        </button>)}
      </div>}
      {!loading && !error && filtered.length > visibleCount && <button className="load-more preset-load-more" onClick={() => setVisibleCount((count) => count + 18)}>{t.more}</button>}
    </div>
  );
}

export function OutfitPresetPicker({
  items, selectedIds, onToggle, language, loading, error,
}: {
  items: OutfitPreset[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  language: Language;
  loading: boolean;
  error: boolean;
}) {
  const t = copy[language];
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [visibleCount, setVisibleCount] = useState(18);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => (category === 'all' || item.category === category) && (!needle || `${item.id} ${item.category} ${item.group} ${item.color} ${item.main} ${item.tags.join(' ')}`.toLowerCase().includes(needle)));
  }, [items, query, category]);
  const visible = filtered.slice(0, visibleCount);

  return (
    <div className="preset-picker">
      <label className="preset-search"><Search size={15} /><input value={query} onChange={(event) => { setQuery(event.target.value); setVisibleCount(18); }} placeholder={t.outfitSearch} /></label>
      <div className="preset-filters outfit-preset-filters" role="group" aria-label={t.all}>
        {(['all', ...CATEGORIES] as const).map((value) => <button key={value} className={category === value ? 'active' : ''} onClick={() => { setCategory(value); setVisibleCount(18); }}>{t[value]}</button>)}
      </div>
      {loading && <div className="catalog-message"><Loader2 className="spin" size={17} />{t.loading}</div>}
      {error && !loading && <div className="catalog-message"><CircleAlert size={17} />{t.error}</div>}
      {!loading && !error && filtered.length === 0 && <div className="catalog-message">{t.none}</div>}
      {!loading && !error && filtered.length > 0 && <div className="preset-grid outfit-preset-grid">
        {visible.map((item) => <button type="button" key={item.id} className={`preset-tile ${selectedIds.includes(item.id) ? 'selected' : ''}`} onClick={() => onToggle(item.id)} aria-pressed={selectedIds.includes(item.id)} title={`${item.id} · ${item.main} · ${item.color}`}>
          <img src={item.thumbUrl} alt={`${item.id} ${item.main}`} loading="lazy" />
          <span className="preset-check">{selectedIds.includes(item.id) ? <Check size={13} /> : <Plus size={13} />}</span>
          <span className="preset-caption"><strong>{item.id}</strong><small>{item.main} · {item.color}</small></span>
        </button>)}
      </div>}
      {!loading && !error && filtered.length > visibleCount && <button className="load-more preset-load-more" onClick={() => setVisibleCount((count) => count + 18)}>{t.more}</button>}
    </div>
  );
}
