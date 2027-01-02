import type { ComponentProps } from 'react';

export const snapshotTableClass = 'alpha-table snapshot-rows min-w-max';

export const snapshotComponents = {
  Table: ({ children, style }: ComponentProps<'table'>) => (
    <table className={snapshotTableClass} style={style}>
      {children}
    </table>
  ),
};
