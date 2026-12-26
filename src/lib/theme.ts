export interface BgPreset {
  id: string;
  label: string;
  color: string;
  swatchBorder: string;
}

export const BG_PRESETS: BgPreset[] = [
  { id: 'slate', label: 'Abu Cerah', color: '#f6f7f9', swatchBorder: '#cbd5e1' },
  { id: 'white', label: 'Putih Bersih', color: '#ffffff', swatchBorder: '#cbd5e1' },
  { id: 'warm', label: 'Krem Lembut', color: '#f4efe6', swatchBorder: '#d6ccc2' },
  { id: 'blue', label: 'Biru Lembut', color: '#edf3fa', swatchBorder: '#bfdbfe' },
  { id: 'sage', label: 'Sage Lembut', color: '#eef3ef', swatchBorder: '#bbf7d0' },
  { id: 'navy', label: 'Navy Gelap', color: '#1e293b', swatchBorder: '#334155' },
  { id: 'charcoal', label: 'Hitam Slate', color: '#0f172a', swatchBorder: '#334155' },
];

export interface BgThemeConfig {
  presetId: string;
  bgColor: string;
  bgImageDataUrl: string;
  overlayOpacity: number; // 0 to 0.9
}

export const DEFAULT_BG_THEME: BgThemeConfig = {
  presetId: 'slate',
  bgColor: '#f6f7f9',
  bgImageDataUrl: '',
  overlayOpacity: 0.35,
};

function getStorageKey(uid: string | null): string {
  return `sablonkasir_bg_theme_${uid || 'guest'}`;
}

export function loadBgTheme(uid: string | null): BgThemeConfig {
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    if (!raw) return DEFAULT_BG_THEME;
    const parsed = JSON.parse(raw) as Partial<BgThemeConfig>;
    return {
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'slate',
      bgColor:
        typeof parsed.bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.bgColor)
          ? parsed.bgColor
          : '#f6f7f9',
      bgImageDataUrl: typeof parsed.bgImageDataUrl === 'string' ? parsed.bgImageDataUrl : '',
      overlayOpacity:
        typeof parsed.overlayOpacity === 'number'
          ? Math.max(0, Math.min(0.9, parsed.overlayOpacity))
          : 0.35,
    };
  } catch {
    return DEFAULT_BG_THEME;
  }
}

export function saveBgTheme(uid: string | null, theme: BgThemeConfig): boolean {
  try {
    localStorage.setItem(getStorageKey(uid), JSON.stringify(theme));
    return true;
  } catch {
    // Fallback: save color only if image exceeded localStorage quota
    try {
      localStorage.setItem(
        getStorageKey(uid),
        JSON.stringify({ ...theme, bgImageDataUrl: '' })
      );
      return false;
    } catch {
      return false;
    }
  }
}

export function isDarkColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 140;
}

export function compressImageToDataUrl(file: File, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        reject(new Error('Gagal memuat gambar.'));
      }
    };
    reader.readAsDataURL(file);
  });
}
