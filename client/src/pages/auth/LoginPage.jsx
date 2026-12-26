import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, CheckCircle2 } from 'lucide-react';
import AuthLayout from './AuthLayout.jsx';
import PasswordInput from '../../components/ui/PasswordInput.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [errors, setErrors] = useState({});
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    setSubmittedNotice(false);
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.email.trim()) {
      nextErrors.email = 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!form.password) {
      nextErrors.password = 'Password is required.';
    } else if (form.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }
    return nextErrors;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmittedNotice(false);
      return;
    }
    setErrors({});
    setSubmittedNotice(true);
  };

  return (
    <AuthLayout
      title="Sign in to KiranaIQ"
      subtitle="Access your store inventory and purchasing workspace."
      footer={
        <>
          New to KiranaIQ?{' '}
          <Link to="/register" className="font-medium text-emerald-700 hover:text-emerald-800">
            Create an account
          </Link>
        </>
      }
    >
      <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-800">
        <Info className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-600" />
        <p className="leading-relaxed">
          <strong>UI preview only:</strong> Backend authentication and database setup are pending
          in a future phase. Form validation works locally, and no credentials are stored or sent.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1.5">
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            value={form.email}
            onChange={handleChange}
            placeholder="owner@yourstore.in"
            autoComplete="email"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
              errors.email
                ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/20'
            }`}
          />
          {errors.email && (
            <p id="login-email-error" className="mt-1.5 text-xs text-rose-600">
              {errors.email}
            </p>
          )}
        </div>

        <PasswordInput
          id="login-password"
          name="password"
          label="Password"
          value={form.password}
          onChange={handleChange}
          placeholder="Enter your password"
          autoComplete="current-password"
          error={errors.password}
        />

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              name="remember"
              checked={form.remember}
              onChange={handleChange}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
            />
            Remember me
          </label>
          <span className="text-xs text-slate-400" title="Available once backend auth is added">
            Forgot password? (Soon)
          </span>
        </div>

        <button
          type="submit"
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 transition-colors cursor-pointer"
        >
          Sign in
        </button>

        {submittedNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5 text-emerald-600" />
            <p className="leading-relaxed">
              Form validation passed. Live sign-in will be enabled after Turso database setup and
              backend authentication are implemented.
            </p>
          </div>
        )}
      </form>
    </AuthLayout>
  );
}
