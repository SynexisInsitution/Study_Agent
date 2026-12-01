// Page count for a doc. Uses the stored value; for older uploads that
// never stored it, reads the PDF from S3 once and saves it.
import UserFile from "../models/userFile.js";
import { getFileBuffer } from "./s3Service.js";
import { getPdfPageCount } from "../integration/src/pipeline.js";

export async function ensureTotalPages(file) {
  if (file?.totalPages) return file.totalPages;
  if (!file?.s3Key) return null;
  try {
    const n = await getPdfPageCount(await getFileBuffer(file.s3Key));
    if (n) await UserFile.updateOne({ _id: file._id }, { $set: { totalPages: n } });
    return n || null;
  } catch (e) {
    console.warn("[pages] couldn't count pages:", e.message);
    return null;
  }
}
