import { Link } from 'react-router';
import { Empty, Page } from '../ui/Page';

export function NotFound({ text = 'This page does not exist.' }: { text?: string }) {
  return (
    <Page>
      <Empty icon="search" title={text}><Link to="/" className="btn btn-accent mt-2">Go to the start page</Link></Empty>
    </Page>
  );
}
