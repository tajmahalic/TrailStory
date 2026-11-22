"use client";

interface Props {
  utcOffset: string;
  correction: string;
  onOffset: (value: string) => void;
  onCorrection: (value: string) => void;
}

export default function BatchTimeFields({ utcOffset, correction, onOffset, onCorrection }: Props) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-white/10 p-4">
      <legend className="px-1 text-sm text-white/80">Align this batch’s capture times</legend>
      <label className="block text-sm text-white/70">
        Trip UTC offset for photos missing a timezone
        <input type="text" value={utcOffset} onChange={(e) => onOffset(e.target.value)} placeholder="For example, -03:00" maxLength={6}
          className="mt-1 block w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-white" />
      </label>
      <p className="text-xs leading-relaxed text-white/50">Leave blank to keep unknown timezones. Existing timezone offsets stay intact. For trips spanning timezones or daylight-saving changes, use separate batches.</p>
      <label className="block text-sm text-white/70">
        Camera clock correction (minutes)
        <input type="number" min={-1440} max={1440} step="any" value={correction} onChange={(e) => onCorrection(e.target.value)}
          className="mt-1 block w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-white" />
      </label>
      <p className="text-xs text-white/50">Minutes to add: use -5 if the camera clock was five minutes fast. Applies to every capture time in this batch.</p>
    </fieldset>
  );
}
