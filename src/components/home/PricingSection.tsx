import React from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { PRICING_TIERS } from '../../data/tools';
import { AppView, LegalModalType } from '../../types/pdf';

interface PricingSectionProps {
  onNavigate: (view: AppView) => void;
  onOpenLegal: (modal: LegalModalType) => void;
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  onNavigate,
  onOpenLegal,
}) => {
  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3.5 py-1 text-xs font-semibold text-blue-700 mb-4">
          <ShieldCheck className="h-3.5 w-3.5" />
          Transparent Pricing
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900">
          Every Browser Tool is Free Today
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Because processing runs on your own device instead of expensive cloud GPUs,
          Doxoryx keeps all 27 web tools free with zero watermarks or forced sign-ups.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {PRICING_TIERS.map((tier) => (
          <div
            key={tier.name}
            className={`relative flex flex-col rounded-3xl p-8 transition ${
              tier.highlighted
                ? 'border-2 border-blue-600 bg-white shadow-xl shadow-blue-600/10'
                : 'border border-slate-200 bg-white card-shadow'
            }`}
          >
            {tier.badge && (
              <span className="absolute -top-3 right-6 rounded-full bg-violet-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
                {tier.badge}
              </span>
            )}
            <h2 className="text-xl font-bold text-slate-900">{tier.name}</h2>
            <p className="mt-2 text-sm text-slate-500">{tier.description}</p>

            <div className="mt-6 flex items-baseline gap-1.5">
              <span className="text-4xl font-extrabold text-slate-900 font-display">
                {tier.price}
              </span>
              <span className="text-sm font-medium text-slate-500">/{tier.period}</span>
            </div>

            <ul className="mt-7 space-y-3 flex-1">
              {tier.features.map((f) => (
                <li key={f} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <Check className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => {
                if (tier.name === 'Team & Enterprise') {
                  onOpenLegal('contact');
                } else {
                  onNavigate({ type: 'tools' });
                }
              }}
              className={`mt-8 w-full rounded-xl py-3 px-4 text-sm font-semibold transition ${
                tier.highlighted
                  ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                  : 'border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              {tier.cta}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
