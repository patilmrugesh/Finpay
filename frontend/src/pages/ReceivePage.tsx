import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  Copy,
  Download,
  QrCode,
  Share2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { ApiError, PublicUser, finpayApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Button, Card } from '@/components/ui/primitives';

function extractFinpayIdFromQr(payload: string): string | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('finpay://')) {
      const url = new URL(trimmed);
      const id = url.searchParams.get('id');
      return id ? id.trim().toLowerCase() : null;
    }
  } catch {
    // Fallback to raw handle parsing
  }
  if (/^[a-zA-Z0-9._-]+@finpay$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return null;
}

export default function ReceivePage() {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'my-qr' | 'scan'>(
    searchParams.get('tab') === 'scan' ? 'scan' : 'my-qr'
  );
  const [copied, setCopied] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [verifiedRecipient, setVerifiedRecipient] = useState<PublicUser | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const qrContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const qrValue = user?.finpayId ? `finpay://pay?id=${user.finpayId}` : '';

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const verifyScannedPayload = async (raw: string) => {
    if (!token) return;
    const finpayId = extractFinpayIdFromQr(raw);
    if (!finpayId) {
      setScanError('That QR code does not contain a valid FinPay ID.');
      return;
    }
    if (finpayId === user?.finpayId?.toLowerCase()) {
      setScanError("That's your own FinPay QR code.");
      return;
    }
    setScanError(null);
    try {
      const recipient = await finpayApi.lookupByFinpayId(finpayId, token);
      setVerifiedRecipient(recipient);
      stopCamera();
    } catch (err) {
      setScanError(err instanceof ApiError ? err.message : 'Recipient could not be verified.');
    }
  };

  const handleCopy = async () => {
    if (!user?.finpayId) return;
    await navigator.clipboard.writeText(user.finpayId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    if (!user?.finpayId) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Pay me on FinPay',
          text: `Send money to my FinPay ID: ${user.finpayId}`,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
  };

  const handleDownloadQr = () => {
    const canvas = qrContainerRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${user?.finpayId || 'finpay-qr'}.png`;
    a.click();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setVerifiedRecipient(null);

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setScanError('Unable to read image.');
        URL.revokeObjectURL(objectUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      URL.revokeObjectURL(objectUrl);
      if (!decoded) {
        setScanError('No QR code detected in the uploaded image.');
        return;
      }
      void verifyScannedPayload(decoded.data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setScanError('Invalid image file.');
    };
    img.src = objectUrl;
  };

  const startCamera = async () => {
    setScanError(null);
    setVerifiedRecipient(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Camera access is not available in this browser. Upload a QR image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });

      const scanFrame = () => {
        if (!streamRef.current || !videoRef.current) return;
        const video = videoRef.current;
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code) {
              void verifyScannedPayload(code.data);
              return;
            }
          }
        }
        if (streamRef.current) {
          requestAnimationFrame(scanFrame);
        }
      };
      requestAnimationFrame(scanFrame);
    } catch {
      setScanError('Camera permission denied or unavailable. You can upload a QR image below.');
      stopCamera();
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Receive & Scan</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Share your FinPay QR code to receive money or scan someone else&apos;s code to pay.
        </p>
      </div>

      <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            setTab('my-qr');
          }}
          className={`rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer ${
            tab === 'my-qr'
              ? 'bg-white dark:bg-[#162033] text-[#172033] dark:text-white shadow-xs'
              : 'text-slate-500 hover:text-[#172033] dark:hover:text-slate-200'
          }`}
        >
          My QR Code
        </button>
        <button
          type="button"
          onClick={() => setTab('scan')}
          className={`rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer ${
            tab === 'scan'
              ? 'bg-white dark:bg-[#162033] text-[#172033] dark:text-white shadow-xs'
              : 'text-slate-500 hover:text-[#172033] dark:hover:text-slate-200'
          }`}
        >
          Scan & Pay
        </button>
      </div>

      {tab === 'my-qr' ? (
        <Card className="p-6 sm:p-8 flex flex-col items-center text-center space-y-5">
          <div>
            <div className="font-semibold text-lg">{user?.fullName}</div>
            <div className="text-sm text-[#2457E7] dark:text-blue-400 font-medium">
              {user?.finpayId}
            </div>
          </div>

          <div
            ref={qrContainerRef}
            className="rounded-2xl bg-white p-5 shadow-xs border border-zinc-200"
          >
            {qrValue ? (
              <QRCodeCanvas value={qrValue} size={220} level="M" includeMargin={false} />
            ) : (
              <div className="h-[220px] w-[220px] flex items-center justify-center text-zinc-400">
                <QrCode className="h-12 w-12" />
              </div>
            )}
          </div>

          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
            Anyone with FinPay can scan this code to verify your FinPay ID before sending money.
          </p>

          <div className="flex flex-wrap justify-center gap-2.5 w-full">
            <Button variant="secondary" size="sm" onClick={handleCopy}>
              {copied ? <Check className="h-4 w-4 mr-1.5" /> : <Copy className="h-4 w-4 mr-1.5" />}
              {copied ? 'Copied' : 'Copy ID'}
            </Button>
            <Button variant="secondary" size="sm" onClick={handleDownloadQr}>
              <Download className="h-4 w-4 mr-1.5" /> Download QR
            </Button>
            <Button size="sm" onClick={handleShare}>
              <Share2 className="h-4 w-4 mr-1.5" /> Share
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-3">
            <Button
              variant={cameraActive ? 'secondary' : 'primary'}
              onClick={cameraActive ? stopCamera : startCamera}
            >
              <Camera className="h-4 w-4 mr-2" />
              {cameraActive ? 'Stop Camera' : 'Use Camera'}
            </Button>
            <label className="inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
              <Upload className="h-4 w-4 mr-2" />
              Upload QR Image
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>
          </div>

          {cameraActive && (
            <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-black aspect-video">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            </div>
          )}

          {scanError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-500"
            >
              {scanError}
            </div>
          )}

          {verifiedRecipient && (
            <div className="rounded-xl border border-[#2457E7]/30 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold">
                  <span>{verifiedRecipient.fullName}</span>
                  <UserCheck className="h-4 w-4 text-[#2457E7]" />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {verifiedRecipient.finpayId}
                </div>
              </div>
              <Button
                onClick={() =>
                  navigate(`/people/${verifiedRecipient.userId}?pay=1`, {
                    state: { peer: verifiedRecipient },
                  })
                }
              >
                Continue to Pay
              </Button>
            </div>
          )}

          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Scanning only verifies the recipient&apos;s FinPay ID. You will always enter the amount and explicitly confirm before any money is sent.
          </p>
        </Card>
      )}
    </div>
  );
}
