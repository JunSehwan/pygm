import { useEffect, useMemo, useState } from "react";
import { FiImage, FiChevronLeft, FiChevronRight } from "react-icons/fi";
import ProfilePhotoLightbox from "../TwoWeeksShared/ProfilePhotoLightbox";

export default function PhotoGallery({
  photos = [],
  blurred = false,
  noticeText = "",
}) {
  const safePhotos = useMemo(() => {
    const rawPhotos = Array.isArray(photos) ? photos.filter((photo) => photo?.url || photo?.previewUrl) : [];

    return rawPhotos.map((photo) => ({
      ...photo,
      displayUrl: photo.url || photo.previewUrl || "",
      url: photo.url || photo.previewUrl || "",
    }));
  }, [photos]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  const photoKey = safePhotos.map((photo) => photo.displayUrl || photo.url).join("|");
  useEffect(() => { setSelectedIndex(0); setZoomOpen(false); }, [photoKey]);
  const current = safePhotos[selectedIndex] || safePhotos[0] || null;

  const move = (direction) => {
    if (!safePhotos.length) return;
    setSelectedIndex((prev) => {
      const next = prev + direction;
      if (next < 0) return safePhotos.length - 1;
      if (next >= safePhotos.length) return 0;
      return next;
    });
  };

  const mainImageClass = "absolute inset-0 h-full w-full cursor-zoom-in object-contain";
  const thumbImageClass = "h-full w-full object-cover";

  return (
    <div>
      <div className="relative overflow-hidden rounded-[30px] border border-zinc-200 bg-zinc-100">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#18283d]">
          {current?.url ? (
            <>
              <img src={current.displayUrl || current.url} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-30 blur-xl" />
              <img
                src={current.displayUrl || current.url}
                alt="프로필 사진"
                role="button"
                tabIndex={0}
                aria-label="프로필 사진 전체보기"
                onClick={() => setZoomOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setZoomOpen(true);
                  }
                }}
                className={mainImageClass}
              />
              <button type="button" onClick={() => setZoomOpen(true)} aria-label="사진 전체보기" className="absolute bottom-3 right-3 z-10 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-bold text-white">전체보기 ↗</button>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center text-zinc-400">
              <FiImage className="text-4xl" />
              <div className="mt-3 text-sm font-semibold">사진 확인 중</div>
            </div>
          )}

          {noticeText ? (
            <div className="absolute left-4 top-4 rounded-full bg-black/55 px-3 py-1 text-xs font-bold text-white backdrop-blur">
              {noticeText}
            </div>
          ) : null}

          {safePhotos.length ? (
            <div className="absolute right-4 top-4 rounded-full bg-black/55 px-3 py-1 text-xs font-bold text-white backdrop-blur">
              {selectedIndex + 1} / {safePhotos.length}
            </div>
          ) : null}

          {safePhotos.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() => move(-1)}
                className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70"
                aria-label="이전 사진"
              >
                <FiChevronLeft />
              </button>
              <button
                type="button"
                onClick={() => move(1)}
                className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70"
                aria-label="다음 사진"
              >
                <FiChevronRight />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {safePhotos.length ? (
        <div className="mt-4 grid grid-cols-5 gap-2">
          {safePhotos.map((photo, index) => (
            <button
              key={photo.id || photo.url}
              type="button"
              onClick={() => setSelectedIndex(index)}
              className={`relative overflow-hidden rounded-2xl border transition ${
                selectedIndex === index ? "border-zinc-950 ring-2 ring-zinc-950/10" : "border-zinc-200"
              }`}
            >
              <div className="aspect-square">
                <img
                  src={photo.displayUrl || photo.url}
                  alt={`프로필 사진 ${index + 1}`}
                  className={thumbImageClass}
                />
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-black/50 py-1 text-[10px] font-bold text-white">
                {photo.label || `사진 ${index + 1}`}
              </div>
            </button>
          ))}
        </div>
      ) : null}
      {zoomOpen ? <ProfilePhotoLightbox photos={safePhotos} index={selectedIndex} onChange={setSelectedIndex} onClose={() => setZoomOpen(false)} /> : null}
    </div>
  );
}
