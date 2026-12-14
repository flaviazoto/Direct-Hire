export function VerifyShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-navy-900 px-4 py-5 text-white sm:px-8">
        <div className="mx-auto max-w-3xl">
          <div className="font-serif text-xl font-bold">Document verification</div>
          <div className="text-xs text-slate-300">Check that a document or invoice was really issued by our office and has not been altered.</div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
