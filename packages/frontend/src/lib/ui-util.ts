import { tmpl } from 'compomint';
import { t } from './i18n.ts';

export function showToast(message: string, type: 'success' | 'error' | 'info' = 'info'): void {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const colors =
    type === 'success'
      ? 'bg-emerald-600 text-white'
      : type === 'error'
        ? 'bg-rose-600 text-white'
        : 'bg-slate-900 text-white';

  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium zev-fade-in ${colors}`;
  el.textContent = message;
  root.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

export function confirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    if (!root) {
      resolve(false);
      return;
    }
    const comp = tmpl.zev.ConfirmModal({
      message,
      onConfirm: () => {
        comp.remove();
        resolve(true);
      },
      onCancel: () => {
        comp.remove();
        resolve(false);
      },
    });
    comp.appendTo(root);
  });
}

export function openModal(compInstance: any): () => void {
  const root = document.getElementById('modal-root');
  if (!root) return () => {};
  compInstance.appendTo(root);
  return () => {
    try {
      compInstance.remove();
    } catch {
      // ignore if already removed
    }
  };
}

export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * SNS 공유용 월간 전비 리포트 카드 PNG 생성 및 다운로드
 */
export function downloadSnsReportCard(stats: {
  nickname: string;
  vehicleLabel: string;
  totalKwh: number;
  totalCostJpy: number;
  realEfficiencyKmKwh: number;
  yenPerKm: number;
  gasSavingJpy: number;
  homeRatioPct: number;
}): void {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 960, 540);
  grad.addColorStop(0, '#064e3b');
  grad.addColorStop(0.55, '#0f172a');
  grad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 540);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('ZEVMAP · MY EV ENERGY REPORT', 48, 66);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(stats.vehicleLabel || 'Japan EV Owner', 48, 122);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Owner: ${stats.nickname}  |  Generated: ${new Date().toISOString().slice(0, 10)}`, 48, 160);

  const cards = [
    { label: '평균 실전비', value: `${stats.realEfficiencyKmKwh} km/kWh` },
    { label: '총 충전량', value: `${stats.totalKwh} kWh` },
    { label: '1km 주행단가', value: `${stats.yenPerKm} 円/km` },
    { label: '가솔린 대비 절감', value: `¥${Number(stats.gasSavingJpy).toLocaleString()}` },
  ];

  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 48 + col * 444;
    const y = 200 + row * 138;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, 420, 114);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '18px sans-serif';
    ctx.fillText(c.label, x + 24, y + 40);
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(c.value, x + 24, y + 88);
  });

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Home Charging Ratio: ${stats.homeRatioPct}%  ·  Total Cost: ¥${Number(stats.totalCostJpy).toLocaleString()}  ·  zevmap.com`, 48, 502);

  const link = document.createElement('a');
  link.download = `zevmap-report-${new Date().toISOString().slice(0, 10)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast(t('copied'), 'success');
}

export function formatYen(v: number | null | undefined): string {
  if (v == null || Number.isNaN(Number(v))) return '-';
  return `¥${Math.round(Number(v)).toLocaleString()}`;
}

export function formatDate(iso?: string | Date | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toISOString().slice(0, 10);
}
