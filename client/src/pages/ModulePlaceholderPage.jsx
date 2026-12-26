import { Link } from 'react-router-dom';
import { ArrowLeft, Clock, CheckCircle2 } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';

export default function ModulePlaceholderPage({ moduleItem }) {
  const { label, icon: Icon, plannedPhase, description, plannedFeatures = [] } = moduleItem;

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <div className="h-12 w-12 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
            {Icon && <Icon className="h-6 w-6" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold text-slate-900">{label}</h2>
              <StatusBadge variant="info" dot>
                {plannedPhase || 'Planned'}
              </StatusBadge>
            </div>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{description}</p>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-600">
              <Clock className="h-4 w-4 text-slate-400 flex-shrink-0" />
              <span>
                This module is a navigation placeholder. Business logic and database integration
                are intentionally deferred until a later phase.
              </span>
            </div>
          </div>
        </div>

        {plannedFeatures.length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-100">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Planned Scope
            </h3>
            <ul className="space-y-2.5">
              {plannedFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <CheckCircle2 className="h-4 w-4 text-slate-300 flex-shrink-0 mt-0.5" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}
