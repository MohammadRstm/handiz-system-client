import type { Days } from "@/shared/hooks/useLinkedChoice";
import { companyToday } from "@/shared/format/time";
import DateInput from "./DateInput";

/** The first and last day of a period, up to today: moving one past the other takes the other along. */
export default function DaysInput({ days, onChange }: { days: Days; onChange: (days: Days) => void }) {
    const today = companyToday();
    return (
        <div className="row" style={{ gap: 6 }}>
            <div style={{ width: 142 }}>
                <DateInput value={days.from} max={today} aria-label="From"
                    onChange={(from) => from && onChange({ from, to: from > days.to ? from : days.to })} />
            </div>
            <span className="muted">to</span>
            <div style={{ width: 142 }}>
                <DateInput value={days.to} max={today} aria-label="To"
                    onChange={(to) => to && onChange({ from: to < days.from ? to : days.from, to })} />
            </div>
        </div>
    );
}
