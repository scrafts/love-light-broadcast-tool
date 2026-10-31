import React, { useId } from 'react';

interface CollapsibleSectionProps {
  title: string;
  children: React.ReactNode;
  className?: string;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({ title, children, className = '' }) => {
  const titleId = useId();

  return (
    <details className={`glass-card collapsible-card ${className}`.trim()} open aria-labelledby={titleId}>
      <summary className="collapsible-heading" title="접기 / 펼치기">
        <h2 className="section-title" id={titleId}>{title}</h2>
        <svg className="collapsible-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="collapsible-content">{children}</div>
    </details>
  );
};
