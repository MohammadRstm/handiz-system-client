import { useDemo } from "./useDemo";

/**
 * Beside a page's title on the public demo, where the companies and figures are made up: nobody should take them for
 * real ones. Nothing anywhere else.
 */
export default function SampleData() {
    if (!useDemo()) return null;
    return <span className="badge badge-hold" style={{ marginLeft: 8, verticalAlign: "middle" }} title="Everything on this page of the demo is made up">Sample data</span>;
}
