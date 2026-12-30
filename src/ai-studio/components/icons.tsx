// Bộ icon AI Studio — dựng lại toàn bộ trên bộ Lucide (nét 2px, đầu nét bo
// tròn) để mọi icon đồng nhất, nét đều ở mọi kích thước. Bản cũ có nhiều path
// SVG sai dữ liệu khiến icon méo mó — giờ lấy trực tiếp component Lucide đã
// kiểm chứng, không còn path tự viết.
import type { ComponentType } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Clipboard,
  ClipboardCopy,
  Dna,
  Download,
  Eraser,
  Globe,
  Hand,
  History,
  Lightbulb,
  Minus,
  Moon,
  Pencil,
  Plus,
  Rocket,
  Scissors,
  Search,
  Shrink,
  Shirt,
  Smile,
  Sparkles,
  SquarePen,
  Star,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

type IconProps = { className?: string };
type LucideIconType = ComponentType<{ className?: string }>;

function wrap(Icon: LucideIconType) {
  return function DefaultSizedIcon({ className = 'w-6 h-6' }: IconProps) {
    return <Icon className={className} />;
  };
}

export const CameraIcon = wrap(Camera);
export const CheckIcon = wrap(Check);
export const ChevronDownIcon = wrap(ChevronDown);
export const ClipboardIcon = wrap(Clipboard);
export const ClipboardCopyIcon = wrap(ClipboardCopy);
export const DnaIcon = wrap(Dna);
export const DownloadIcon = wrap(Download);
export const EraserIcon = wrap(Eraser);
export const ExclamationIcon = wrap(TriangleAlert);
export const FaceSmileIcon = wrap(Smile);
export const GlobeIcon = wrap(Globe);
export const HandIcon = wrap(Hand);
export const HistoryIcon = wrap(History);
export const LightbulbIcon = wrap(Lightbulb);
export const MagicWandIcon = wrap(Wand2);
export const MagnifyingGlassIcon = wrap(Search);
export const MinusIcon = wrap(Minus);
export const MoonIcon = wrap(Moon);
export const PencilIcon = wrap(Pencil);
export const PencilSquareIcon = wrap(SquarePen);
export const PlusIcon = wrap(Plus);
export const ResetZoomIcon = wrap(Shrink);
export const RocketIcon = wrap(Rocket);
export const ScissorsIcon = wrap(Scissors);
export const SparklesIcon = wrap(Sparkles);
export const StarIcon = wrap(Star);
export const SunIcon = wrap(Sun);
export const TrashIcon = wrap(Trash2);
export const TshirtIcon = wrap(Shirt);
export const UploadIcon = wrap(Upload);
export const UserIcon = wrap(User);
export const WandIcon = wrap(Wand2);
export const ZoomInIcon = wrap(ZoomIn);
export const ZoomOutIcon = wrap(ZoomOut);
