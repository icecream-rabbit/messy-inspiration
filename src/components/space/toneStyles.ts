import type { NoteTone } from '../../types/models';

export const TONE_SURFACE_CLASSES: Record<NoteTone, string> = {
  paper:
    'bg-white dark:bg-[#2E302C] border-[#C8C4B8] dark:border-[#555850]',
  sand:
    'bg-[#F5E9C8] dark:bg-[#3B3423] border-[#CBB37A] dark:border-[#7F6E45]',
  sage:
    'bg-[#DFECE2] dark:bg-[#24372E] border-[#93B39D] dark:border-[#4D7360]',
  mist:
    'bg-[#E0EBF4] dark:bg-[#25323E] border-[#95AFC6] dark:border-[#516E87]',
  clay:
    'bg-[#F3DFD6] dark:bg-[#3B2B27] border-[#C89D8B] dark:border-[#7E5B52]',
};

export const TONE_EDITOR_BG_CLASSES: Record<NoteTone, string> = {
  paper: 'bg-[#FAF9F5] dark:bg-[#212320]',
  sand: 'bg-[#F7EED5] dark:bg-[#2B261A]',
  sage: 'bg-[#E6F0E8] dark:bg-[#1B2922]',
  mist: 'bg-[#E6EFF6] dark:bg-[#1C2630]',
  clay: 'bg-[#F5E5DD] dark:bg-[#2C201D]',
};

export const TONE_SWATCHES: Array<{ tone: NoteTone; swatchClass: string }> = [
  {
    tone: 'paper',
    swatchClass:
      'bg-white dark:bg-[#2E302C] border-[#B6B2A6] dark:border-[#6A6E64]',
  },
  {
    tone: 'sand',
    swatchClass:
      'bg-[#EFE0B4] dark:bg-[#49402B] border-[#B89F62] dark:border-[#8F7C4E]',
  },
  {
    tone: 'sage',
    swatchClass:
      'bg-[#CEE2D3] dark:bg-[#2D4539] border-[#7DA48B] dark:border-[#59846E]',
  },
  {
    tone: 'mist',
    swatchClass:
      'bg-[#CFE0EE] dark:bg-[#2D3E4D] border-[#7E9EB8] dark:border-[#5D7E9A]',
  },
  {
    tone: 'clay',
    swatchClass:
      'bg-[#ECCFC2] dark:bg-[#48342F] border-[#B78876] dark:border-[#8C655B]',
  },
];
