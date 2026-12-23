import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import Modal from "@/shared/components/Overlays/Modal";
import { useApplication } from "../talentApi";
import CvViewer from "./CvViewer";

/**
 * An applicant's CV on its own, as a link opens it (?application=12&cv=1, as Proton does). Opening it only shows: a
 * PDF or picture is read through the same short link as in the application's window, and a Word file waits for its
 * Download button instead of downloading by itself.
 */
export default function CvWindow({ id, onClose }: { id: number; onClose: () => void }) {
    const query = useApplication(id);
    return (
        <Modal size="lg" title={query.data ? `${query.data.name}'s CV` : "CV"} onClose={onClose}
            foot={<button type="button" className="btn" onClick={onClose}>Close</button>}>
            {query.data ? <CvViewer application={query.data} />
                : query.isError ? <LoadError error={query.error} retry={() => query.refetch()} what="the CV" /> : <SkeletonLines lines={6} />}
        </Modal>
    );
}
