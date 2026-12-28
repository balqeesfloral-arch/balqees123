// WebKit home-screen apps can silently ignore print() (WebKit bug 327504).
// In the installed iOS app prepare a local PDF and invoke Share on a fresh tap.
function installed() {
  return (
    navigator.standalone === true ||
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches
  );
}
function appleMobile() {
  return (
    navigator.standalone === true ||
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}
export function printOfficeFrame(frame) {
  const preview = frame.closest('dialog');
  if (!preview?.open || frame.hidden || !frame.contentDocument?.body) return;
  if (installed() && appleMobile()) return sharePrint(frame, preview);
  const target = frame.contentWindow;
  const inApp = installed();
  const abort = new AbortController();
  const done = () => {
    abort.abort();
    if (preview.open && inApp) preview.close();
  };
  const options = { once: true, signal: abort.signal };
  preview.addEventListener('close', () => abort.abort(), options);
  target.addEventListener('afterprint', done, options);
  window.addEventListener('afterprint', done, options);
  try {
    target.focus();
    target.print();
  } catch {
    abort.abort();
    return sharePrint(frame, preview);
  }
}

async function sharePrint(frame, preview) {
  if (document.querySelector('#officeSharePrint')) return;
  const panel = document.createElement('dialog');
  panel.id = 'officeSharePrint';
  panel.dir = 'rtl';
  panel.setAttribute('aria-labelledby', 'officePrintTitle');
  panel.innerHTML = `<h2 id="officePrintTitle">طباعة المستند</h2>
 <p role="status">جارٍ تجهيز ملف PDF على جهازك…</p>
 <button type="button" data-share hidden>فتح خيارات الطباعة</button>
 <a hidden download>تنزيل PDF</a>
 <button type="button" data-return>العودة إلى المكتب</button>`;
  const status = panel.querySelector('p'),
    share = panel.querySelector('[data-share]'),
    save = panel.querySelector('a');
  const stop = new AbortController();
  const finish = () => {
    if (panel.open) panel.close();
    if (preview.open) preview.close();
  };
  panel.querySelector('[data-return]').onclick = finish;
  // Some share extensions background the app without settling navigator.share.
  let leftApp = false;
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!share.disabled || !panel.open) return;
      if (document.hidden) leftApp = true;
      else if (leftApp) finish();
    },
    { signal: stop.signal },
  );
  preview.addEventListener('close', () => panel.close(), { once: true, signal: stop.signal });
  panel.addEventListener(
    'close',
    () => {
      stop.abort();
      if (save.hasAttribute('href')) {
        const link = save.href;
        setTimeout(() => URL.revokeObjectURL(link), 60000);
      }
      panel.remove();
    },
    { once: true },
  );
  document.body.append(panel);
  panel.showModal();
  const watchdog = setTimeout(() => {
    if (panel.open && save.hidden)
      status.textContent = 'استغرق تجهيز المستند وقتًا. يمكنك الرجوع إلى المكتب وإعادة المحاولة.';
  }, 25000);
  try {
    const { makePrintFile } = await import('./office-print-pdf.js');
    const file = await makePrintFile(frame.contentDocument, stop.signal, (page, count) => {
      status.textContent = 'تجهيز صفحة ' + page + ' من ' + count + '…';
    });
    if (!panel.open) return;
    save.href = URL.createObjectURL(file);
    save.download = file.name;
    save.hidden = false;
    const payload = { files: [file] };
    if (!navigator.share || (navigator.canShare && !navigator.canShare(payload))) {
      status.textContent = 'نزّل الملف، ثم افتحه واختر «طباعة» من قائمة المشاركة.';
      return;
    }
    status.textContent = 'اضغط «فتح خيارات الطباعة» ثم اختر «طباعة» من قائمة المشاركة.';
    share.hidden = false;
    share.onclick = async () => {
      if (share.disabled) return;
      leftApp = false;
      share.disabled = true;
      try {
        await navigator.share(payload);
        if (panel.open) finish();
      } catch (error) {
        if (!panel.open) return;
        if (error.name === 'AbortError') finish();
        else {
          share.disabled = false;
          status.textContent = 'تعذر فتح المشاركة. أعد المحاولة أو نزّل الملف واطبعه من تطبيق الملفات.';
        }
      }
    };
  } catch (error) {
    if (panel.open)
      status.textContent = 'تعذّر تجهيز الملف. ارجع إلى المكتب وأعد المحاولة أو افتح المكتب في Safari للطباعة.';
  } finally {
    clearTimeout(watchdog);
  }
}
