import { HelpActions } from '../help';
import { PublicLayout } from './public-layout';

export function PublicShell() {
  return <PublicLayout help={<HelpActions />} />;
}
