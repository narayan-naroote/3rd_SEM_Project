import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, CheckCircle2, Mail, Save, UserCircle2 } from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  BUSINESS_CATEGORIES,
  type AuthUser,
  type Business,
} from '../types/marketplace';

interface OwnerProfileSettingsProps {
  user: AuthUser;
  token: string;
  primaryBusiness: Business | null;
  onSaved: (updatedUser: AuthUser, updatedBusiness: Business | null) => void;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Dedicated "Profile & Business Settings" panel inside the Owner Portal.
 * Supports uploading a profile picture / business logo (.jpg, .png, .webp, max 2MB)
 * with live circular preview, and permanently saves personal & business details to SQLite.
 */
export function OwnerProfileSettings({
  user,
  token,
  primaryBusiness,
  onSaved,
}: OwnerProfileSettingsProps) {
  const [ownerName, setOwnerName] = useState(user.name);
  const [businessName, setBusinessName] = useState(primaryBusiness?.name || '');
  const [category, setCategory] = useState(
    primaryBusiness?.category || BUSINESS_CATEGORIES[0]
  );
  const [phone, setPhone] = useState(primaryBusiness?.phone || user.phone || '');
  const [area, setArea] = useState(primaryBusiness?.area || user.address || '');
  const [description, setDescription] = useState(primaryBusiness?.description || '');
  const [openTime, setOpenTime] = useState(primaryBusiness?.open_time || '09:00');
  const [closeTime, setCloseTime] = useState(primaryBusiness?.close_time || '20:00');

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>(
    user.profile_image || primaryBusiness?.owner_profile_image || ''
  );
  const [previewLoadError, setPreviewLoadError] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Sync when owner/business record updates from server or tab switch
  useEffect(() => {
    setOwnerName(user.name);
    setPhone((prev) => prev || primaryBusiness?.phone || user.phone || '');
    setArea((prev) => prev || primaryBusiness?.area || user.address || '');
    if (!avatarFile) {
      setAvatarPreview(user.profile_image || primaryBusiness?.owner_profile_image || '');
      setPreviewLoadError(false);
    }
  }, [user, primaryBusiness, avatarFile]);

  useEffect(() => {
    if (primaryBusiness) {
      setBusinessName(primaryBusiness.name);
      setCategory(primaryBusiness.category);
      setPhone(primaryBusiness.phone);
      setArea(primaryBusiness.area);
      setDescription(primaryBusiness.description);
      setOpenTime(primaryBusiness.open_time);
      setCloseTime(primaryBusiness.close_time);
    }
  }, [primaryBusiness]);

  useEffect(() => {
    return () => {
      if (avatarPreview.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setUploadError(null);
    setFeedback(null);
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setUploadError('Please upload a JPG, PNG, or WebP image file.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('Image is too large. Maximum allowed size is 2 MB.');
      event.target.value = '';
      return;
    }

    setAvatarFile(file);
    setPreviewLoadError(false);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('owner_name', ownerName.trim());
      formData.append('business_name', businessName.trim());
      formData.append('category', category);
      formData.append('phone', phone.trim());
      formData.append('area', area.trim());
      formData.append('description', description.trim());
      formData.append('open_time', openTime);
      formData.append('close_time', closeTime);
      if (primaryBusiness?.id !== undefined) {
        formData.append('business_id', String(primaryBusiness.id));
      }
      if (avatarFile) {
        formData.append('profile_image', avatarFile);
      }

      const res = await apiRequest<{
        user: AuthUser;
        business: Business | null;
        message?: string;
      }>('/api/owner/profile', {
        method: 'PUT',
        token,
        body: formData,
      });

      setAvatarFile(null);
      setAvatarPreview(res.user.profile_image || '');
      setPreviewLoadError(false);
      onSaved(res.user, res.business);
      setFeedback({
        kind: 'success',
        text: res.message || 'Profile updated successfully',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not save your profile settings.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="owner-profile-heading"
      className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6"
    >
      <div className="border-b border-slate-100 pb-4 space-y-1">
        <h2 id="owner-profile-heading" className="text-xl font-bold text-slate-900">
          Profile &amp; Business Settings
        </h2>
        <p className="text-sm text-slate-600">
          Your profile photo and details appear in the Owner Portal and on your public listing card
          visible to customers.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2.5 p-3.5 text-sm rounded-lg border ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {feedback.kind === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Profile Picture / Business Logo Upload */}
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-white shadow-sm bg-slate-200 flex items-center justify-center shrink-0">
            {avatarPreview && !previewLoadError ? (
              <img
                src={avatarPreview}
                alt="Owner profile preview"
                referrerPolicy="no-referrer"
                onError={() => setPreviewLoadError(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <UserCircle2 className="w-12 h-12 text-slate-400" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-2 flex-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Profile Picture / Business Logo
            </h3>
            <p className="text-xs text-slate-600">
              Upload a JPG, PNG, or WebP image (maximum size 2 MB). Preview updates immediately
              before saving.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <label
                htmlFor="owner-profile-picture-input"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer transition-colors"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{avatarFile ? 'Choose Different Photo' : 'Upload Photo'}</span>
              </label>
              <input
                id="owner-profile-picture-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarChange}
                className="sr-only"
              />
              {avatarFile && (
                <span className="text-xs text-emerald-700 font-medium">
                  Selected: {avatarFile.name} ({(avatarFile.size / 1024).toFixed(0)} KB)
                </span>
              )}
            </div>
            {uploadError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {uploadError}
              </p>
            )}
          </div>
        </div>

        {/* Editable Personal & Business Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="op-owner-name" className="block text-sm font-medium text-slate-700">
              Owner Full Name
            </label>
            <input
              id="op-owner-name"
              type="text"
              required
              maxLength={100}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-business-name" className="block text-sm font-medium text-slate-700">
              Business Name
            </label>
            <input
              id="op-business-name"
              type="text"
              maxLength={120}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Shree Ganesh Electricals"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-category" className="block text-sm font-medium text-slate-700">
              Service Category
            </label>
            <select
              id="op-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {BUSINESS_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-phone" className="block text-sm font-medium text-slate-700">
              Phone / WhatsApp Number
            </label>
            <input
              id="op-phone"
              type="tel"
              maxLength={30}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98XXX XXXXX"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-email" className="block text-sm font-medium text-slate-700">
              Email Address <span className="text-xs font-normal text-slate-400">(read-only)</span>
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="op-email"
                type="email"
                readOnly
                value={user.email}
                className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-slate-100 text-slate-600 border border-slate-200 rounded-lg cursor-not-allowed"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-area" className="block text-sm font-medium text-slate-700">
              Business Address / Location &amp; Service Area
            </label>
            <input
              id="op-area"
              type="text"
              maxLength={200}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g. Indiranagar, Bengaluru"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-open-time" className="block text-sm font-medium text-slate-700">
              Opening Time (IST)
            </label>
            <input
              id="op-open-time"
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-close-time" className="block text-sm font-medium text-slate-700">
              Closing Time (IST)
            </label>
            <input
              id="op-close-time"
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="op-description" className="block text-sm font-medium text-slate-700">
            Short Bio / Description of Services
          </label>
          <textarea
            id="op-description"
            rows={3}
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your experience, specialties, and coverage areas..."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <p className="text-[11px] text-slate-400 text-right tabular-nums">
            {description.length}/600
          </p>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg shadow-sm transition-colors"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
