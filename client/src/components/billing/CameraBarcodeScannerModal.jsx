import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Camera, SwitchCamera, AlertCircle, Keyboard, CheckCircle2 } from 'lucide-react';

const DUPLICATE_COOLDOWN_MS = 1800;

const SUPPORTED_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'qr_code',
];

/**
 * Browser camera barcode scanner modal.
 * - Requests camera permission ONLY when opened.
 * - Uses native BarcodeDetector when supported; falls back to dynamic @zxing/browser import.
 * - Always releases video tracks cleanly on close/unmount.
 * - Provides manual barcode/SKU entry fallback when camera is unavailable or denied.
 */
export default function CameraBarcodeScannerModal({
  open,
  title = 'Scan Barcode with Camera',
  subtitle = 'Point the camera at an EAN, UPC, or Code 128 barcode.',
  onClose,
  onScanCode,
  keepOpenOnScan = true,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const zxingControlsRef = useRef(null);
  const lastScanRef = useRef({ code: '', at: 0 });
  const mountedRef = useRef(true);

  const [status, setStatus] = useState('idle'); // idle | starting | scanning | error | unsupported
  const [errorMsg, setErrorMsg] = useState('');
  const [devices, setDevices] = useState([]);
  const [activeDeviceId, setActiveDeviceId] = useState('');
  const [decoderEngine, setDecoderEngine] = useState('');
  const [lastFeedback, setLastFeedback] = useState(null); // { type: 'ok' | 'warn' | 'error', text }
  const [manualCode, setManualCode] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore stop errors
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDetectedCode = useCallback(
    async (rawCode, source = 'camera') => {
      const code = String(rawCode || '').trim();
      if (!code) return;

      const now = Date.now();
      if (
        source === 'camera' &&
        lastScanRef.current.code === code &&
        now - lastScanRef.current.at < DUPLICATE_COOLDOWN_MS
      ) {
        setLastFeedback({
          type: 'warn',
          text: `Duplicate scan ignored (${code}). Move away briefly or scan next item.`,
        });
        return;
      }

      lastScanRef.current = { code, at: now };

      try {
        const result = await onScanCode?.(code);
        if (!mountedRef.current) return;

        if (result && result.ok === false) {
          setLastFeedback({
            type: 'error',
            text: result.message || `No matching registered product for "${code}".`,
          });
        } else {
          setLastFeedback({
            type: 'ok',
            text: result?.message || `Scanned barcode: ${code}`,
          });
          if (!keepOpenOnScan) {
            stopCamera();
            onClose?.();
          }
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setLastFeedback({
          type: 'error',
          text: err.message || `Could not process barcode "${code}".`,
        });
      }
    },
    [keepOpenOnScan, onClose, onScanCode, stopCamera]
  );

  const startCamera = useCallback(
    async (preferredDeviceId = '') => {
      stopCamera();
      setErrorMsg('');
      setLastFeedback(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('unsupported');
        setErrorMsg(
          'Camera access is not supported in this browser or context (requires HTTPS or localhost). Use manual entry or a USB scanner below.'
        );
        return;
      }

      setStatus('starting');

      try {
        const constraints = {
          audio: false,
          video: preferredDeviceId
            ? { deviceId: { exact: preferredDeviceId } }
            : { facingMode: { ideal: 'environment' } },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (!videoEl) {
          stopCamera();
          return;
        }
        videoEl.srcObject = stream;
        await videoEl.play();

        // Populate available video cameras for switching
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
          setDevices(videoInputs);
          const currentTrack = stream.getVideoTracks()[0];
          const currentId = currentTrack?.getSettings?.()?.deviceId || preferredDeviceId;
          if (currentId) setActiveDeviceId(currentId);
        } catch {
          // enumerateDevices optional
        }

        // Prefer native BarcodeDetector when available; fall back to dynamic @zxing/browser
        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          setDecoderEngine('Native BarcodeDetector');
          const detector = new window.BarcodeDetector({ formats: SUPPORTED_FORMATS });
          setStatus('scanning');

          const tick = async () => {
            if (!mountedRef.current || !streamRef.current || !videoRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                  await handleDetectedCode(barcodes[0].rawValue, 'camera');
                }
              }
            } catch {
              // ignore transient frame decode error
            }
            if (mountedRef.current && streamRef.current) {
              rafRef.current = requestAnimationFrame(tick);
            }
          };
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setDecoderEngine('ZXing fallback');
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          if (!mountedRef.current || !streamRef.current) return;
          const reader = new BrowserMultiFormatReader();
          setStatus('scanning');

          const controls = await reader.decodeFromStream(
            stream,
            videoEl,
            (result) => {
              if (result?.getText?.()) {
                handleDetectedCode(result.getText(), 'camera');
              }
            }
          );
          if (!mountedRef.current) {
            controls?.stop?.();
            return;
          }
          zxingControlsRef.current = controls;
        }
      } catch (err) {
        stopCamera();
        if (!mountedRef.current) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMsg(
            'Camera permission was denied. Allow camera access in your browser settings, or enter the barcode/SKU manually below.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMsg(
            'No camera device was detected on this device. Use manual entry or a USB keyboard-wedge scanner.'
          );
        } else {
          setErrorMsg(
            err?.message || 'Unable to start camera stream. Use manual barcode entry below.'
          );
        }
        setStatus('error');
      }
    },
    [handleDetectedCode, stopCamera]
  );

  useEffect(() => {
    mountedRef.current = true;
    if (open) {
      lastScanRef.current = { code: '', at: 0 };
      setManualCode('');
      startCamera('');
    } else {
      stopCamera();
      setStatus('idle');
    }
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  if (!open) return null;

  const handleSwitchCamera = () => {
    if (devices.length < 2) return;
    const currentIndex = devices.findIndex((d) => d.deviceId === activeDeviceId);
    const nextDevice = devices[(currentIndex + 1) % devices.length];
    if (nextDevice?.deviceId) {
      startCamera(nextDevice.deviceId);
    }
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    await handleDetectedCode(code, 'manual');
    setManualCode('');
  };

  const handleCloseModal = () => {
    stopCamera();
    onClose?.();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close scanner"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Camera preview */}
          <div className="relative rounded-xl bg-slate-900 overflow-hidden aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${status === 'scanning' ? 'opacity-100' : 'opacity-20'}`}
            />

            {status === 'scanning' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-64 max-w-[80%] h-28 border-2 border-emerald-400 rounded-xl shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              </div>
            )}

            {(status === 'starting' || status === 'idle') && (
              <p className="absolute text-xs text-slate-200">Requesting camera access...</p>
            )}

            {(status === 'error' || status === 'unsupported') && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-slate-900/90 text-slate-100">
                <AlertCircle className="h-7 w-7 text-amber-400 mb-2" />
                <p className="text-xs leading-relaxed max-w-sm">{errorMsg}</p>
                {status === 'error' && (
                  <button
                    type="button"
                    onClick={() => startCamera(activeDeviceId)}
                    className="mt-3 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    Retry Camera
                  </button>
                )}
              </div>
            )}

            {status === 'scanning' && devices.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900/75 text-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-900 cursor-pointer"
              >
                <SwitchCamera className="h-3.5 w-3.5" />
                Switch Camera
              </button>
            )}

            {status === 'scanning' && decoderEngine && (
              <span className="absolute top-2.5 left-2.5 rounded bg-slate-900/70 px-2 py-0.5 text-[10px] text-emerald-300 font-medium">
                Live • {decoderEngine}
              </span>
            )}
          </div>

          {lastFeedback && (
            <div
              className={`rounded-lg px-3 py-2 flex items-center gap-2 text-xs ${
                lastFeedback.type === 'ok'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : lastFeedback.type === 'warn'
                  ? 'bg-amber-50 border border-amber-200 text-amber-800'
                  : 'bg-rose-50 border border-rose-200 text-rose-700'
              }`}
            >
              {lastFeedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
              )}
              <span>{lastFeedback.text}</span>
            </div>
          )}

          {/* Manual fallback */}
          <form onSubmit={handleManualSubmit} className="space-y-1.5 pt-2 border-t border-slate-100">
            <label
              htmlFor="manual-barcode-entry"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <Keyboard className="h-3.5 w-3.5 text-slate-400" />
              Manual Barcode / SKU Fallback
            </label>
            <div className="flex gap-2">
              <input
                id="manual-barcode-entry"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Type or scan barcode / SKU..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-900 disabled:opacity-40 cursor-pointer"
              >
                Lookup
              </button>
            </div>
          </form>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleCloseModal}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Done Scanning
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
