'use client';

import { Modal } from '@heroui/react/modal';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { timings } from '@/lib/ui-motion';

interface DialogProps {
  title: ReactNode;
  mobileFullScreen?: boolean;
  size?: 'default' | 'wide' | 'medium';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({ title, size, mobileFullScreen, open, onOpenChange, children, footer }: DialogProps) {
  return (
    <Modal.Backdrop
      isOpen={open}
      isDismissable
      onOpenChange={onOpenChange}
      data-full-mobile={mobileFullScreen}
      className="alpha-backdrop"
    >
      <Modal.Container className="alpha-dialog-container" data-size={size}>
        <Modal.Dialog className="outline-none">
          <motion.div
            className="alpha-dialog"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: timings.panel, ease: 'easeOut' }}
          >
            <Modal.Header className="flex items-center justify-between gap-3">
              <Modal.Heading className="text-lg font-semibold">{title}</Modal.Heading>
              <Modal.CloseTrigger
                aria-label="Close"
                className="grid size-11 place-items-center text-muted-foreground hover:text-foreground"
              />
            </Modal.Header>
            <Modal.Body className="min-h-0 overflow-y-auto">{children}</Modal.Body>
            {footer && <Modal.Footer className="flex justify-end gap-2">{footer}</Modal.Footer>}
          </motion.div>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function FullScreenDialog({
  title,
  open,
  onOpenChange,
  children,
  className = '',
}: Omit<DialogProps, 'size' | 'footer'> & { className?: string }) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} className="fixed inset-0 z-[1300] bg-background">
      <Modal.Container className="h-dvh w-full">
        <Modal.Dialog aria-label={typeof title === 'string' ? title : undefined} className="h-full outline-none">
          <motion.div
            className={`flex h-full min-h-0 flex-col overflow-hidden bg-background ${className}`}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            transition={{ duration: timings.panel, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
