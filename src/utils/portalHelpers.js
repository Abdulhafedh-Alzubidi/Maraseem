// src/utils/portalHelpers.js
// مساعدات إنشاء وفك تشفير روابط بوابات اللجان الميدانية والمزامنة السحابية العامة
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { auth } from '../firebase';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 2000;
const MAX_CDATA_LENGTH = 65536;

export function isSafeQrDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return false;
  const trimmed = dataUrl.trim();
  if (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  if (/^data:image\/svg\+xml(;charset=utf-8)?;base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    try {
      const b64 = trimmed.slice(trimmed.indexOf(',') + 1);
      const decoded = atob(b64);
      if (/<script\b|javascript:|on\w+\s*=/i.test(decoded)) return false;
      return true;
    } catch {
      return false;
    }
  }
  if (/^data:image\/svg\+xml(;charset=utf-8)?,/i.test(trimmed)) {
    try {
      const decoded = decodeURIComponent(trimmed.slice(trimmed.indexOf(',') + 1));
      if (/<script\b|javascript:|on\w+\s*=/i.test(decoded)) return false;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function isSafeImageUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizePhoneForTel(phone) {
  if (typeof phone !== 'string') return '';
  return phone.replace(/[^0-9+]/g, '');
}

export function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function getWeddingCacheKey(uid) {
  const key = `maraseem_wedding_cache_${uid}`;
  // One-time migration from the pre-rename key so existing cached
  // wedding data survives the Zawwijoona -> Maraseem rename.
  try {
    const legacyKey = `zawwijoona_wedding_cache_${uid}`;
    const legacy = localStorage.getItem(legacyKey);
    if (legacy !== null) {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, legacy);
      }
      localStorage.removeItem(legacyKey);
    }
  } catch {
    // Ignore storage access errors
  }
  return key;
}

export function getMassWeddingCacheKey(uid) {
  return `maraseem_latest_mass_wedding_data_${uid}`;
}

export function getCommitteeCacheKey(uid, committeeId) {
  return `maraseem_com_${uid}_${committeeId}`;
}

export function getBroadcastTemplatesCacheKey(uid) {
  return `maraseem_broadcast_templates_${uid}`;
}

export function clearUserLocalCaches(uid) {
  try {
    if (uid) {
      localStorage.removeItem(getWeddingCacheKey(uid));
      localStorage.removeItem(getMassWeddingCacheKey(uid));
      localStorage.removeItem(getBroadcastTemplatesCacheKey(uid));
    }
    // Remove scoped committee keys for this user and any legacy unscoped keys
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        (uid && key.startsWith(`maraseem_com_${uid}_`)) ||
        key === 'maraseem_latest_mass_wedding_data' ||
        key === 'maraseem_broadcast_templates' ||
        (key.startsWith('maraseem_com_') && (!uid || !key.startsWith(`maraseem_com_${uid}_`)))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

function clampString(val, maxLen = 500) {
  return typeof val === 'string' ? val.slice(0, maxLen) : '';
}

function validateCommitteePortalData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = clampString(raw.id, 128);
  if (!id) return null;

  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks
        .slice(0, 200)
        .filter((t) => t && typeof t === 'object' && !Array.isArray(t))
        .map((t, i) => ({
          id: clampString(typeof t.id === 'string' || typeof t.id === 'number' ? String(t.id) : `t-${i}`, 64),
          text: clampString(t.text, 500),
          completed: Boolean(t.completed),
        }))
    : [];

  const members = Array.isArray(raw.members)
    ? raw.members
        .slice(0, 1000)
        .filter((m) => m && typeof m === 'object' && !Array.isArray(m))
        .map((m, i) => ({
          id: clampString(typeof m.id === 'string' || typeof m.id === 'number' ? String(m.id) : `m-${i}`, 64),
          name: clampString(m.name, 200),
          role: clampString(m.role, 200),
          phone: clampString(m.phone, 40),
        }))
    : [];

  return {
    id,
    name: clampString(raw.name, 200),
    nameEn: clampString(raw.nameEn, 200),
    leader: clampString(raw.leader, 200),
    phone: clampString(raw.phone, 40),
    location: clampString(raw.location, 300),
    tasks,
    members,
    weddingTitle: clampString(raw.weddingTitle, 200) || 'العرس الجماعي الخيري',
    weddingDate: clampString(raw.weddingDate, 40),
    organizer: clampString(raw.organizer, 200) || 'اللجنة العليا المنظمة',
  };
}

// رابط نقي وموجز جداً لضمان رمز QR سريع المسح وواضح على أي كاميرا هاتف
export function getCleanCommitteePortalUrl(committee) {
  const baseUrl = window.location.origin + window.location.pathname;
  if (!committee) return baseUrl;
  return `${baseUrl}?portal=committee&committeeId=${encodeURIComponent(committee.id)}`;
}

// رابط مع كود بيانات مضغوط ذاتي التشغيل (يعمل بدون حساب وبدون إنترنت)
export function getEncodedCommitteePortalUrl(committee, weddingInfo = {}) {
  const baseUrl = window.location.origin + window.location.pathname;
  if (!committee) return baseUrl;

  try {
    const compactData = {
      id: committee.id,
      name: committee.name || '',
      leader: committee.leader || '',
      phone: committee.phone || '',
      location: committee.location || '',
      tasks: (committee.tasks && committee.tasks.length > 0)
        ? committee.tasks.map((t) => ({ id: t.id, text: t.text, completed: !!t.completed }))
        : (committee.responsibilities || []).map((r, i) => ({ id: `t-${i}`, text: r, completed: false })),
      members: (committee.members || []).map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role || '',
        phone: m.phone || '',
      })),
      weddingTitle: weddingInfo?.title || 'العرس الجماعي الخيري',
      weddingDate: weddingInfo?.date || '',
      organizer: weddingInfo?.organizer || 'اللجنة العليا المنظمة',
    };

    const jsonStr = JSON.stringify(compactData);
    const b64 = btoa(
      encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (_, p1) =>
        String.fromCharCode(parseInt(p1, 16))
      )
    );

    return `${baseUrl}?portal=committee&committeeId=${encodeURIComponent(committee.id)}&cdata=${encodeURIComponent(b64)}`;
  } catch (err) {
    console.error('Failed to encode committee data for URL:', err);
    return getCleanCommitteePortalUrl(committee);
  }
}

// الرابط الرئيسي المستخدم للمشاركة والمزامنة
export function generateCommitteePortalUrl(committee, weddingInfo = {}) {
  // تخزين محلي فوري مرتبط بحساب المستخدم فقط
  const uid = auth.currentUser?.uid;
  if (uid && committee?.id) {
    try {
      localStorage.setItem(
        getCommitteeCacheKey(uid, committee.id),
        JSON.stringify({
          ...committee,
          weddingTitle: weddingInfo?.title || 'العرس الجماعي الخيري',
          weddingDate: weddingInfo?.date || '',
          organizer: weddingInfo?.organizer || 'اللجنة العليا المنظمة',
        })
      );
    } catch (e) {
      console.warn(e);
    }
  }

  // إرجاع الرابط مع الكود المشفر الذاتي لضمان العمل 100% بدون حساب
  return getEncodedCommitteePortalUrl(committee, weddingInfo);
}

// فك تشفير البيانات المشفرة ذاتياً داخل الرابط مع التحقق من الحجم والبنية
export function decodeCommitteePortalData(cdata) {
  if (!cdata || typeof cdata !== 'string' || cdata.length > MAX_CDATA_LENGTH) return null;
  try {
    const decoded = decodeURIComponent(cdata);
    if (decoded.length > MAX_CDATA_LENGTH) return null;
    const jsonStr = decodeURIComponent(
      Array.prototype.map
        .call(atob(decoded), (c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return validateCommitteePortalData(JSON.parse(jsonStr));
  } catch (err) {
    console.error('Failed to decode committee portal data:', err);
    return null;
  }
}

// نشر بيانات اللجنة إلى قاعدة البيانات السحابية العامة للقراءة المفتوحة
export async function syncCommitteeToPublicFirestore(db, committee, weddingInfo = {}) {
  if (!db || !committee || !committee.id) return;
  // قواعد Firestore لا تسمح بالكتابة إلا لصاحب اللجنة المسجل دخوله
  const ownerUid = auth.currentUser?.uid;
  if (!ownerUid) return;
  try {
    const publicDocRef = doc(db, 'public_committees', committee.id);
    const payload = {
      id: committee.id,
      ownerUid,
      name: committee.name || '',
      nameEn: committee.nameEn || '',
      leader: committee.leader || '',
      phone: committee.phone || '',
      location: committee.location || '',
      tasks: (committee.tasks && committee.tasks.length > 0)
        ? committee.tasks
        : (committee.responsibilities || []).map((r, i) => ({ id: `t-${i}`, text: r, completed: false })),
      members: committee.members || [],
      weddingTitle: weddingInfo?.title || 'العرس الجماعي الخيري',
      weddingDate: weddingInfo?.date || '',
      organizer: weddingInfo?.organizer || 'اللجنة العليا المنظمة',
      updatedAt: new Date().toISOString(),
    };
    await setDoc(publicDocRef, payload, { merge: true });
  } catch (err) {
    console.warn('Could not sync to public_committees in Firestore:', err);
  }
}

// جلب بيانات اللجنة من السحاب العام للقراءة بدون حساب
export async function fetchCommitteeFromPublicFirestore(db, committeeId) {
  if (!db || !committeeId) return null;
  try {
    const publicDocRef = doc(db, 'public_committees', committeeId);
    const snapshot = await getDoc(publicDocRef);
    if (snapshot.exists()) {
      return snapshot.data();
    }
  } catch (err) {
    console.warn('Could not fetch from public_committees:', err);
  }
  return null;
}

// دالة موثوقة بنسبة 100% لتحميل الصور عبر Blob في جميع المتصفحات
export function downloadDataUrlAsBlob(dataUrl, filename) {
  try {
    const parts = dataUrl.split(';base64,');
    const contentType = parts[0].split(':')[1] || 'image/png';
    const raw = window.atob(parts[1]);
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    for (let i = 0; i < rawLength; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    const blob = new Blob([uInt8Array], { type: contentType });
    const blobUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = blobUrl;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();

    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    }, 250);
    return true;
  } catch (err) {
    console.error('Download via Blob failed, fallback to direct open:', err);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => document.body.removeChild(link), 250);
    return false;
  }
}
