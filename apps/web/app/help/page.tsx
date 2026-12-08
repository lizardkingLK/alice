import { Metadata } from 'next';
import {
  HelpPageFrame,
  HELP_ROBOTS,
} from '@/app/help/_components/help-page-frame';
import { DocsSectionIndex } from '@/app/docs/_components/docs-section-index';
import {
  getHelpSections,
  getHelpShellDescription,
  helpHref,
} from '@/app/help/_lib/help';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Help',
  robots: HELP_ROBOTS,
};

export default async function HelpPage() {
  const sections = await getHelpSections();

  return (
    <HelpPageFrame>
      <DocsSectionIndex
        title="Help"
        intro="Browse topics, or press"
        description={getHelpShellDescription()}
        sections={sections}
        hrefForSlug={helpHref}
      />
    </HelpPageFrame>
  );
}
