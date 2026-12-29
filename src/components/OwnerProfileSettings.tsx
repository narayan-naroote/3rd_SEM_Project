import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  BUSINESS_CATEGORIES,
  DEFAULT_OWNER_AVATAR_URL,
  resolveUserAvatar,
  type AuthUser,
  type Business,
} from '../types/marketplace';
import { UserAvatar } from './UserAvatar';

interface OwnerProfileSettingsProps {
  user: AuthUser;
  token: string;
  primaryBusiness: Business | null;
  onSaved: (updatedUser: AuthUser, updatedBusiness: Business | null) => void;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Business Owner "My Profile" panel with:
 * - Clean View Mode displaying the owner's avatar (or default owner SVG), contact & business summary
 * - Edit Mode toggled by "Edit Profile" with Upload/Change/Remove photo (max 2 MB JPG/PNG/WebP),
 *   full validation, Save Changes & Cancel actions.
 */
export function OwnerProfileSettings({
  user,
  token,
  primaryBusiness,
  onSaved,
}: OwnerProfileSettingsProps) {
  const [isEditing, setIsEditing] = useState(false);

  const [ownerName, setOwnerName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [businessName, setBusinessName] = useState(primaryBusiness?.name || '');
  const [category, setCategory] = useState(
    primaryBusiness?.category || BUSINESS_CATEGORIES[0]
  );
  const [phone, setPhone] = useState(primaryBusiness?.phone || user.phone || '');
  const [area, setArea] = useState(primaryBusiness?.area || user.address || '');
  const [city, setCity] = useState(user.city || '');
  const [description, setDescription] = useState(primaryBusiness?.description || user.bio || '');
  const [openTime, setOpenTime] = useState(primaryBusiness?.open_time || '09:00');
  const [closeTime, setCloseTime] = useState(primaryBusiness?.close_time || '20:00');

  const currentAvatarUrl = resolveUserAvatar(user);
  const isCustomPhoto =
    Boolean(user.profile_image) &&
    user.profile_image !== DEFAULT_OWNER_AVATAR_URL;

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string>(currentAvatarUrl);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  function resetFormFields() {
    setOwnerName(user.name);
    setEmail(user.email);
    setBusinessName(primaryBusiness?.name || '');
    setCategory(primaryBusiness?.category || BUSINESS_CATEGORIES[0]);
    setPhone(primaryBusiness?.phone || user.phone || '');
    setArea(primaryBusiness?.area || user.address || '');
    setCity(user.city || '');
    setDescription(primaryBusiness?.description || user.bio || '');
    setOpenTime(primaryBusiness?.open_time || '09:00');
    setCloseTime(primaryBusiness?.close_time || '20:00');
    if (avatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarFile(null);
    setRemovePhoto(false);
    setAvatarPreview(resolveUserAvatar(user));
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  useEffect(() => {
    if (!isEditing) {
      resetFormFields();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, primaryBusiness, isEditing]);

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
      setUploadError('Invalid format. Please choose a JPG, JPEG, PNG, or WebP image.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setUploadError(`Image is too large (${sizeMb} MB). Maximum allowed size is 2 MB.`);
      event.target.value = '';
      return;
    }

    if (avatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarFile(file);
    setRemovePhoto(false);
    setAvatarPreview(URL.createObjectURL(file));
  }

  function handleRemovePhoto() {
    if (avatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarFile(null);
    setRemovePhoto(true);
    setUploadError(null);
    setAvatarPreview(DEFAULT_OWNER_AVATAR_URL);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ownerName.trim()) {
      setFeedback({ kind: 'error', text: "Owner's full name is required." });
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim().toLowerCase())) {
      setFeedback({ kind: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('owner_name', ownerName.trim());
      formData.append('email', email.trim().toLowerCase());
      formData.append('business_name', businessName.trim());
      formData.append('category', category);
      formData.append('phone', phone.trim());
      formData.append('area', area.trim());
      formData.append('city', city.trim());
      formData.append('description', description.trim());
      formData.append('open_time', openTime);
      formData.append('close_time', closeTime);
      if (primaryBusiness?.id !== undefined) {
        formData.append('business_id', String(primaryBusiness.id));
      }
      if (avatarFile) {
        formData.append('profile_image', avatarFile);
      } else if (removePhoto) {
        formData.append('remove_photo', 'true');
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
      setRemovePhoto(false);
      setAvatarPreview(resolveUserAvatar(res.user));
      setIsEditing(false);
      onSaved(res.user, res.business);
      setFeedback({
        kind: 'success',
        text: res.message || 'Profile updated successfully.',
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

  const canRemoveCurrent =
    Boolean(avatarFile) || (isCustomPhoto && !removePhoto);

  return (
    <section
      aria-labelledby="owner-profile-heading"
      className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 id="owner-profile-heading" className="text-xl font-bold text-slate-900">
            My Profile
          </h2>
          <p className="text-sm text-slate-600">
            Manage your owner photo, contact details, and primary business listing information.
          </p>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setIsEditing(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-colors"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
            <span>Edit Profile</span>
          </button>
        )}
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

      {!isEditing ? (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-5 bg-slate-50 border border-slate-200 rounded-xl">
            <UserAvatar user={user} sizeClass="w-24 h-24 border-2 border-white shadow-sm" />
            <div className="space-y-1 min-w-0">
              <h3 className="text-xl font-bold text-slate-900 truncate">{user.name}</h3>
              <p className="text-sm text-teal-700 font-semibold">
                {primaryBusiness?.name || 'Business Owner Account'}
                {primaryBusiness?.category ? ` · ${primaryBusiness.category}` : ''}
              </p>
              <p className="text-xs text-slate-500">
                {isCustomPhoto ? 'Custom profile photo uploaded' : 'Using default owner avatar'}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Email Address
              </dt>
              <dd className="font-semibold text-slate-900 break-words">{user.email}</dd>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Mobile Number
              </dt>
              <dd className="font-semibold text-slate-900">
                {primaryBusiness?.phone || user.phone || 'Not added yet'}
              </dd>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Business Address
              </dt>
              <dd className="font-semibold text-slate-900">
                {primaryBusiness?.area || user.address || 'Not added yet'}
              </dd>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                City
              </dt>
              <dd className="font-semibold text-slate-900">{user.city || 'Not added yet'}</dd>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Operating Hours (IST)
              </dt>
              <dd className="font-semibold text-slate-900 tabular-nums">
                {primaryBusiness
                  ? `${primaryBusiness.open_time} – ${primaryBusiness.close_time}`
                  : `${openTime} – ${closeTime}`}
              </dd>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1 md:col-span-2">
              <dt className="text-xs font-medium text-slate-500">Business Description</dt>
              <dd className="text-slate-700 leading-relaxed">
                {primaryBusiness?.description || user.bio || 'No business description added yet.'}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Profile Picture / Business Logo Upload */}
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center gap-5">
            <UserAvatar
              src={avatarPreview}
              name={ownerName || user.name}
              role="owner"
              sizeClass="w-24 h-24 border-2 border-white shadow-sm"
            />

            <div className="space-y-2 flex-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Profile Picture / Business Logo
              </h3>
              <p className="text-xs text-slate-600">
                Upload a JPG, JPEG, PNG, or WebP image (maximum size 2 MB). Removing your photo
                restores the default owner avatar.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <label
                  htmlFor="owner-profile-picture-input"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{avatarFile || (isCustomPhoto && !removePhoto) ? 'Change Photo' : 'Upload Photo'}</span>
                </label>
                <input
                  ref={fileInputRef}
                  id="owner-profile-picture-input"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handleAvatarChange}
                  className="sr-only"
                />
                {canRemoveCurrent && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove Photo</span>
                  </button>
                )}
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
              <label htmlFor="op-email" className="block text-sm font-medium text-slate-700">
                Email Address
              </label>
              <input
                id="op-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="op-phone" className="block text-sm font-medium text-slate-700">
                Mobile / WhatsApp Number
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
              <label htmlFor="op-area" className="block text-sm font-medium text-slate-700">
                Business Address / Service Area
              </label>
              <input
                id="op-area"
                type="text"
                maxLength={200}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Indiranagar, Main Road"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="op-city" className="block text-sm font-medium text-slate-700">
                City
              </label>
              <input
                id="op-city"
                type="text"
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bengaluru"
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

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="op-open-time" className="block text-sm font-medium text-slate-700">
                  Opens (IST)
                </label>
                <input
                  id="op-open-time"
                  type="time"
                  value={openTime}
                  onChange={(e) => setOpenTime(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="op-close-time" className="block text-sm font-medium text-slate-700">
                  Closes (IST)
                </label>
                <input
                  id="op-close-time"
                  type="time"
                  value={closeTime}
                  onChange={(e) => setCloseTime(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="op-description" className="block text-sm font-medium text-slate-700">
              Business Description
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

          <div className="pt-3 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                resetFormFields();
                setIsEditing(false);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Cancel</span>
            </button>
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
      )}
    </section>
  );
}
