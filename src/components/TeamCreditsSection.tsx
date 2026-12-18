import React from 'react';
import { ShieldCheck, Code2, Palette, Layers } from 'lucide-react';
import { APP_VERSION_LABEL } from '../utils/appVersion';

export interface Contributor {
  name: string;
  role: string;
  contribution: string;
  initials: string;
  icon: 'arch' | 'ui' | 'code' | 'sec';
}

export const TEAM_CONTRIBUTORS: Contributor[] = [
  {
    name: 'Zhacary Marikit',
    role: 'Lead System Architect & Full-Stack Integration',
    contribution:
      'Architected the Studyspace workspace, IT111/IT112 built-in coursework vault, Firebase cloud synchronization, and Review & Web Studio workflows.',
    initials: 'ZM',
    icon: 'arch',
  },
  {
    name: 'Janiel Abastas',
    role: 'UI/UX Design & Frontend Accessibility',
    contribution:
      'Designed the retro-modern black-and-gold interface, responsive navigation drawer, drag-and-drop file importing, and student-friendly typography.',
    initials: 'JA',
    icon: 'ui',
  },
  {
    name: 'Jino Redoblado',
    role: 'Code Studio & Real-Time WebSocket Sync',
    contribution:
      'Built the multi-language Code Studio editor, server compiler pipeline (C, C++, Python, TypeScript, SQL, Bash), and live WebSocket presence sync.',
    initials: 'JR',
    icon: 'code',
  },
  {
    name: 'James Boniao',
    role: 'Security, Local Storage & Quality Assurance',
    contribution:
      'Implemented IndexedDB offline persistence, password-locked Secret folder protection, JSON backup export/restore, and student usability validation.',
    initials: 'JB',
    icon: 'sec',
  },
];

export function TeamCreditsSection() {
  const renderIcon = (kind: Contributor['icon']) => {
    if (kind === 'arch') return <Layers className="h-3.5 w-3.5 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />;
    if (kind === 'ui') return <Palette className="h-3.5 w-3.5 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />;
    if (kind === 'code') return <Code2 className="h-3.5 w-3.5 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />;
    return <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />;
  };

  return (
    <section className="space-y-4">
      <div className="ios-line flex flex-wrap items-end justify-between gap-2 border-b pb-3">
        <div>
          <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
            Studyspace {APP_VERSION_LABEL} · Group 4
          </div>
          <h2 className="mt-0.5 font-display text-xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2]">
            Credits &amp; Contributions
          </h2>
        </div>
        <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
          Accessible, safe &amp; continuously evolving
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {TEAM_CONTRIBUTORS.map((member) => (
          <article
            key={member.name}
            className="ios-card flex flex-col justify-between p-5"
          >
            <div>
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181715] font-mono text-sm font-bold text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.22)] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#07080a]">
                  {member.initials}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-display text-base font-bold text-[#181715] dark:text-[#f0ece2]">
                    {member.name}
                  </h3>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
                    {renderIcon(member.icon)}
                    <span className="truncate">{member.role}</span>
                  </div>
                </div>
              </div>
              <p className="mt-3.5 text-xs leading-relaxed text-[#575147] dark:text-[#b5afa2]">
                {member.contribution}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
