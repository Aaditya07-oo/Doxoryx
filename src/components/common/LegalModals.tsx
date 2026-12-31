import React from 'react';
import { LegalModalType } from '../../types/pdf';
import { Modal } from './Modal';

interface LegalModalsProps {
  active: LegalModalType;
  onClose: () => void;
}

export const LegalModals: React.FC<LegalModalsProps> = ({ active, onClose }) => {
  if (!active) return null;

  const titles: Record<Exclude<LegalModalType, null>, string> = {
    about: 'About Doxoryx',
    contact: 'Contact Doxoryx',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
  };

  return (
    <Modal open={!!active} title={titles[active]} onClose={onClose}>
      {active === 'about' && (
        <div className="space-y-4">
          <p>
            <strong>Doxoryx</strong> is a modern, browser-native PDF editing and
            conversion toolkit designed to deliver commercial-grade document tools without
            uploading sensitive files to external servers.
          </p>
          <p>
            Core document rendering is handled locally by <strong>PDF.js</strong>, structural
            editing and ISO 32000-2 AES-256 encryption are powered by{' '}
            <strong>@cantoo/pdf-lib</strong>, DOCX parsing uses <strong>Mammoth.js</strong>,
            and Word export uses the <strong>docx</strong> OOXML generator.
          </p>
          <p>
            Its modular TypeScript service layer keeps processing logic separate from UI
            components so the application is ready for Capacitor packaging on Android.
          </p>
          <p>
            Doxoryx was created by <strong>Aditya Choudhary</strong>, Founder &amp;
            Creator, with the goal of keeping professional PDF tools private, fast, and
            free in the browser.
          </p>
        </div>
      )}

      {active === 'contact' && (
        <div className="space-y-4">
          <p>
            Doxoryx operates strictly as a client-side web application with no backend
            messaging server attached.
          </p>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700">
            <p>
              <strong>Contact:</strong> Doxoryx does not currently publish a public
              support email address. Because the application is fully client-side,
              there is no account system or backend inbox — a verified contact
              channel will be listed here once one is configured.
            </p>
            <p className="mt-2">
              In the meantime, bug reports and feature requests are welcome through
              the project&apos;s public repository issue tracker when it becomes
              available.
            </p>
          </div>
          <p className="text-xs text-slate-500">
            Note: Because Doxoryx never uploads or stores your documents, we cannot
            recover lost document passwords or inspect files you processed locally.
          </p>
        </div>
      )}

      {active === 'privacy' && (
        <div className="space-y-4">
          <h3 className="text-base font-bold text-slate-900">1. Zero Document Uploads</h3>
          <p>
            Every PDF, image, and Word document you select or drop into Doxoryx is read
            and processed exclusively inside your device&apos;s browser memory. Documents are
            never uploaded to, stored on, or inspected by any remote Doxoryx server.
          </p>
          <h3 className="text-base font-bold text-slate-900">2. Temporary Session Memory</h3>
          <p>
            Preview thumbnails and download links use temporary local Blob URLs. You may
            revoke all active URLs at any time using the <strong>Clear Session Data</strong>{' '}
            button in the footer, and your browser automatically clears session memory when
            the tab is closed.
          </p>
          <h3 className="text-base font-bold text-slate-900">3. Passwords &amp; Security</h3>
          <p>
            Passwords entered into Protect PDF or Unlock PDF never leave your device. Files
            are checked locally for valid magic-byte signatures before parsing.
          </p>
          <h3 className="text-base font-bold text-slate-900">4. External Assets</h3>
          <p>
            Typography stylesheets are requested from Google Fonts when online; no document
            content or metadata is ever shared with third parties.
          </p>
          <h3 className="text-base font-bold text-slate-900">5. Cookies &amp; Browser Storage</h3>
          <p>
            Doxoryx does not set any cookies and does not use <code>localStorage</code>,{' '}
            <code>sessionStorage</code>, IndexedDB, or any other persistent browser storage for
            your documents or activity. The single exception is the cookie-consent preference
            itself, stored under the key <code>pdfstudio_cookie_consent</code> so the consent
            banner does not reappear on every visit. You can clear it at any time via your
            browser settings.
          </p>
          <h3 className="text-base font-bold text-slate-900">6. Analytics &amp; Tracking</h3>
          <p>
            No analytics, advertising, or tracking scripts are currently configured in
            Doxoryx. We do not collect usage statistics, device fingerprints, or browsing
            behavior. If analytics are introduced in the future, they will be disclosed here
            and will require your consent before activation.
          </p>
          <h3 className="text-base font-bold text-slate-900">7. Third-Party Services</h3>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Google Fonts</strong> — the interface font files are requested from
              fonts.googleapis.com / fonts.gstatic.com when you are online. This is a
              standard stylesheet request; no document data is involved.
            </li>
            <li>
              <strong>Hosting provider</strong> — the static files that make up this website
              are served by our hosting provider, which may process standard server log data
              (such as IP address and request time) like any web host.
            </li>
            <li>
              <strong>Everything else</strong> — PDF parsing, editing, conversion, encryption,
              and compression all run locally inside your browser using open-source libraries
              (PDF.js, @cantoo/pdf-lib, Mammoth.js, docx, JSZip). No document bytes are sent to
              any server.
            </li>
          </ul>
        </div>
      )}

      {active === 'terms' && (
        <div className="space-y-4">
          <h3 className="text-base font-bold text-slate-900">1. Acceptable Use</h3>
          <p>
            You agree to use Doxoryx solely for lawful purposes and only on documents you
            own or are explicitly authorized to modify. In particular, the Unlock PDF tool
            must only be used on files you have legal permission to decrypt or unrestrict.
          </p>
          <h3 className="text-base font-bold text-slate-900">2. Local Processing &amp; Backups</h3>
          <p>
            Because edits occur inside browser memory, always retain a backup of important
            original documents and verify exported files before deleting source copies.
          </p>
          <h3 className="text-base font-bold text-slate-900">3. Warranty Disclaimer</h3>
          <p>
            Doxoryx is provided &ldquo;as is&rdquo; without warranties regarding absolute
            layout fidelity for complex proprietary DOCX files or recovery of severely
            corrupted PDF streams.
          </p>
          <h3 className="text-base font-bold text-slate-900">4. Limitation of Liability</h3>
          <p>
            To the maximum extent permitted by law, Doxoryx and its operators shall not be
            liable for any indirect, incidental, or consequential damages arising from your use
            of the tools, including but not limited to data loss, failed conversions, or
            incorrectly processed documents. Always verify outputs and keep backups of
            important files.
          </p>
          <h3 className="text-base font-bold text-slate-900">5. Intellectual Property</h3>
          <p>
            The Doxoryx name, interface, and original content are the property of their
            respective owners. Documents you process remain yours; the application claims no
            rights over them.
          </p>
          <h3 className="text-base font-bold text-slate-900">6. Changes to These Terms</h3>
          <p>
            These terms may be updated from time to time. Continued use of Doxoryx after
            changes constitutes acceptance of the revised terms. Questions can be sent via the
            Contact page.
          </p>
        </div>
      )}
    </Modal>
  );
};
