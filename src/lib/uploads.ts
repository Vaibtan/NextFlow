"use client";

interface SignedAssembly {
  params: string;
  signature: string;
}

interface AssemblyResultFile {
  ssl_url?: string;
  url?: string;
}

type AssemblyResults = Record<string, AssemblyResultFile[]>;

interface AssemblyResponse {
  ok?: string;
  error?: string;
  message?: string;
  assembly_ssl_url?: string;
  assembly_url?: string;
  results?: AssemblyResults;
}

const POLL_INTERVAL_MS = 800;
const POLL_TIMEOUT_MS = 60_000;

/**
 * Direct-from-browser upload to Transloadit (design-decisions §6).
 * Pulls a signed Assembly from `/api/uploads/transloadit-signature`,
 * POSTs the file straight to api2.transloadit.com, polls for completion,
 * and returns the CDN URL of the first result.
 */
export async function uploadImageToTransloadit(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<{ url: string }> {
  const sigRes = await fetch("/api/uploads/transloadit-signature", {
    method: "POST",
  });
  if (!sigRes.ok) {
    throw new Error(`Failed to fetch upload signature (HTTP ${sigRes.status})`);
  }
  const signed: SignedAssembly = await sigRes.json();

  const initial = await postWithProgress(file, signed, onProgress);
  if (initial.error) {
    throw new Error(initial.message ?? initial.error);
  }

  // Sometimes the template completes synchronously and `results` is on the
  // initial response — skip polling in that case.
  if (initial.ok === "ASSEMBLY_COMPLETED" && initial.results) {
    return { url: extractFirstResultUrl(initial.results) };
  }

  const pollUrl = initial.assembly_ssl_url ?? initial.assembly_url;
  if (!pollUrl) throw new Error("Transloadit returned no assembly URL");

  const completed = await pollAssembly(pollUrl);
  if (!completed.results) throw new Error("Assembly completed without results");
  return { url: extractFirstResultUrl(completed.results) };
}

function postWithProgress(
  file: File,
  signed: SignedAssembly,
  onProgress: (frac: number) => void,
): Promise<AssemblyResponse> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("params", signed.params);
    fd.append("signature", signed.signature);
    // Transloadit accepts any field name for the file — we use "file".
    fd.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "https://api2.transloadit.com/assemblies");
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    });
    xhr.addEventListener("load", () => {
      try {
        resolve(JSON.parse(xhr.responseText) as AssemblyResponse);
      } catch {
        reject(new Error("Invalid response from Transloadit"));
      }
    });
    xhr.addEventListener("error", () =>
      reject(new Error("Network error during upload")),
    );
    xhr.send(fd);
  });
}

async function pollAssembly(url: string): Promise<AssemblyResponse> {
  const started = Date.now();
  while (Date.now() - started < POLL_TIMEOUT_MS) {
    const res = await fetch(url);
    const data = (await res.json()) as AssemblyResponse;
    if (data.ok === "ASSEMBLY_COMPLETED") return data;
    if (data.error) throw new Error(data.message ?? data.error);
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error("Upload timed out");
}

function extractFirstResultUrl(results: AssemblyResults): string {
  for (const stepName of Object.keys(results)) {
    const files = results[stepName];
    if (Array.isArray(files) && files.length > 0) {
      const first = files[0];
      const url = first?.ssl_url ?? first?.url;
      if (url) return url;
    }
  }
  throw new Error("No result URL found in assembly results");
}
