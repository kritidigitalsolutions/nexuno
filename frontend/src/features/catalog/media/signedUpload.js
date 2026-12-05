export function uploadMedia({ endpoint, file, azure, contentType, signal, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('PUT', endpoint);
    if (contentType) xhr.setRequestHeader('Content-Type', contentType);
    if (azure) xhr.setRequestHeader('x-ms-blob-type', 'BlockBlob');
    xhr.timeout = 15 * 60 * 1000;
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300
      ? resolve() : reject(new Error(`Storage returned HTTP ${xhr.status}. Check the signed URL, headers, and expiry.`));
    xhr.onerror = () => reject(new Error('Cloud upload failed. Check the endpoint and its allowed origins (CORS).'));
    xhr.ontimeout = () => reject(new Error('Cloud upload timed out. Get a valid signed URL and retry.'));
    xhr.onabort = () => reject(new Error('Upload canceled.'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(file);
  });
}
