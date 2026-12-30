import type { ComponentProps } from 'react';

export const snapshotComponents = {
  Table: ({ children, style }: ComponentProps<'table'>) => (
    <table className="alpha-table min-w-max" style={style}>
      {children}
    </table>
  ),
};
