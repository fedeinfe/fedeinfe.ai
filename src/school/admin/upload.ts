// Sends a file of a lesson in pieces. A piece that does not get there is sent again.
const piece = 8 * 1024 * 1024;
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** How long a film lasts, and a picture of it for when the lesson has no cover. */
function film(file: Blob) {
  return new Promise<number>((done, fail) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => fail(Error("Questo video non si apre: serve un .mp4 normale (H.264)."));
    video.src = URL.createObjectURL(file);
  });
}

export async function send(lesson: string, name: string, file: Blob, tell: (share: number) => void) {
  if (file.size > 400 * 1024 * 1024) throw Error("Il file supera i 400 MB. Comprimilo e riprova.");
  if (name === "lesson.json" || !/^[\p{L}\p{N}_-][\p{L}\p{M}\p{N}_. ()-]*$/u.test(name.normalize("NFC"))) throw Error("Cambia nome al file: lettere, numeri, spazi e trattini vanno bene.");
  const seconds = name === "video.mp4" ? await film(file) : 0;
  const sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  let offset = 0;
  for (let tries = 0; ; ) {
    tell(file.size ? offset / file.size : 1);
    const query = new URLSearchParams({ lesson, name: name.normalize("NFC"), offset: String(offset), total: String(file.size), sha256, seconds: String(seconds) });
    const response = await fetch("/api/school/admin/file?" + query, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: file.slice(offset, offset + piece) }).catch(() => null);
    if (response?.status === 201) return tell(1);
    if (response?.status === 202) {
      offset += piece;
      tries = 0;
      continue;
    }
    if (response?.status === 409) {
      // Part of it was already there from a try that stopped.
      offset = (await response.json()).size;
      if (++tries < 5) continue;
    }
    if (response?.status === 404) throw Error("Devi rientrare: la sessione è scaduta.");
    if (response?.status === 507) throw Error("Sul server c’è poco spazio. Prima va liberato.");
    if (response && response.status < 500 && response.status !== 409 && response.status !== 422) throw Error("Il server non accetta questo file.");
    if (response?.status === 422) offset = 0;
    if (++tries > 5) throw Error("Il caricamento si è fermato. Riprova: riparte da dove era.");
    await new Promise((go) => setTimeout(go, tries * 1200));
  }
}
