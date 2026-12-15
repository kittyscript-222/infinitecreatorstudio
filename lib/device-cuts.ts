// Keep the original storage key for older device copies.
export function projectKey(
  user: string,
  workspace: string,
  reel: string,
  profile?: string,
) {
  return JSON.stringify([
    user,
    workspace,
    profile ? reel + ":" + profile : reel,
  ]);
}
export function cutDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ics-reel-projects", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("cuts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Home only needs to know if a copy exists. Don't load the media blobs here.
export async function hasSavedCut(key: string) {
  const db = await cutDatabase();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const req = db
        .transaction("cuts", "readonly")
        .objectStore("cuts")
        .getKey(key);
      req.onsuccess = () => resolve(req.result === key);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
