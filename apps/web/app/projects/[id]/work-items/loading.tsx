import { RegistryLoadingPage } from '@/components/registry-page-shell';
import { getWorkItemsRegistryPageMeta } from '@/app/work-items/_helpers/work-item-registry-skeleton.server';

export default async function ProjectWorkItemsLoading() {
  return <RegistryLoadingPage meta={await getWorkItemsRegistryPageMeta()} />;
}
