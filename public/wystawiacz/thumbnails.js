(function () {
  "use strict";
  const placeholder = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";
  const cache = new Map(), queue = [];
  let running = 0, resolvePhoto = () => null;
  const boundFiles = new WeakMap(), pendingImages = new Set();
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      pendingImages.delete(entry.target);
      request(entry.target);
    }
  }, { rootMargin: "200px" }) : null;
  function record(name) {
    const photo = resolvePhoto(name);
    if (!photo?.file) return null;
    let entry = cache.get(name);
    if (entry?.file !== photo.file) {
      if (entry?.url && entry.url !== entry.original) URL.revokeObjectURL(entry.url);
      entry = { name, file: photo.file, original: photo.url, url: "", queued: false, targets: new Set() };
      cache.set(name, entry);
    }
    return entry;
  }
  function request(image) {
    const entry = record(image.dataset.thumbnailName);
    if (!entry) return;
    if (entry.url) { image.src = entry.url; return; }
    entry.targets.add(image);
    if (!entry.queued) { entry.queued = true; queue.push(entry); void pump(); }
  }
  async function pump() {
    if (running >= 2 || !queue.length) return;
    const entry = queue.shift(); running++;
    let bitmap;
    try {
      bitmap = await createImageBitmap(entry.file, { resizeWidth: 240, resizeQuality: "low" });
      const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .7));
      if (!blob) throw Error("No thumbnail");
      if (cache.get(entry.name) !== entry) return;
      entry.url = URL.createObjectURL(blob);
    } catch { entry.url = entry.original; }
    finally {
      bitmap?.close();
      if (cache.get(entry.name) === entry) for (const image of entry.targets) {
        if (image.isConnected && image.dataset.thumbnailName === entry.name) image.src = entry.url || placeholder;
      }
      entry.targets.clear(); running--; void pump();
    }
  }
  window.WorkspaceThumbnails = {
    mount(resolve) { resolvePhoto = resolve; },
    // Keep render keys stable: bind() fills only the img source without rebuilding its card.
    url(name) { return record(name) ? placeholder : null; },
    bind(root) {
      for (const image of pendingImages) if (!image.isConnected) { observer?.unobserve(image); pendingImages.delete(image); }
      for (const image of root.querySelectorAll("img[data-thumbnail-name]")) {
        const entry=record(image.dataset.thumbnailName);
        if(!entry||boundFiles.get(image)===entry.file)continue;
        boundFiles.set(image,entry.file);
        if (observer) { pendingImages.add(image); observer.observe(image); } else request(image);
      }
      for (const [name, entry] of cache) {
        for(const image of entry.targets)if(!image.isConnected)entry.targets.delete(image);
        if (!resolvePhoto(name)) {
        if (entry.url && entry.url !== entry.original) URL.revokeObjectURL(entry.url);
        cache.delete(name);
        }
      }
    },
  };
})();
