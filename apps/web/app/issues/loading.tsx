import {
  REGISTRY_PAGES,
  RegistryLoadingPage,
} from '@/components/registry-page-shell';

export default function IssuesLoadingPage() {
  return <RegistryLoadingPage meta={REGISTRY_PAGES.issues} />;
}
