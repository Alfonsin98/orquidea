import { Orchid, OrchidMLPrediction } from '../types/orchid';

function formatIcsDateUTC(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Genera y abre un evento .ics estándar (RFC 5545) 100% offline
 * para agendar el próximo riego en el Calendario nativo de iOS / Android.
 */
export async function scheduleWateringInCalendar(
  orchid: Orchid,
  prediction: OrchidMLPrediction
): Promise<boolean> {
  const targetDate = new Date(prediction.nextWaterDateISO);
  // Programar a las 09:00 AM hora local del día recomendado
  const start = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    9,
    0,
    0
  );
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const summary = `Regar ${orchid.name} (${orchid.genus})`;
  const description = [
    `Recordatorio botánico generado por OrquiML.`,
    `Intervalo adaptado: cada ${prediction.predictedWaterIntervalDays} días.`,
    `Ubicación: ${orchid.locationName}.`,
    `Sustrato: ${orchid.substrate}.`,
    `Revisa el color del velamen antes de aplicar agua.`,
  ].join('\n');

  const uid = `orquiml-${orchid.id}-${start.getTime()}@orquiml.local`;
  const nowStamp = formatIcsDateUTC(new Date());

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OrquiML//Botanical Care PWA//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${formatIcsDateUTC(start)}`,
    `DTEND:${formatIcsDateUTC(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(orchid.locationName || 'Invernadero / Hogar')}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const fileName = `Riego_${orchid.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.ics`;

  // En iOS, navigator.share con archivo .ics o descarga directa abre Calendario de Apple
  if (typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([blob], fileName, { type: 'text/calendar' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: summary,
        });
        return true;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return false;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
