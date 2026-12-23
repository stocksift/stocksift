export function PageHead({ tag, title, children }: { tag: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="page-head wrap text-center">
      <span className="tag">{tag}</span>
      <h1 className="h-big mx-auto mt-6 max-w-[880px]">{title}</h1>
      {children ? <p className="lead mx-auto mt-4 max-w-[750px]">{children}</p> : null}
    </div>
  );
}
