'use client';

import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';

import { useEnv } from '@/context/EnvContext';
import { useReaderStore } from '@/store/readerStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useResponsiveSize } from '@/hooks/useResponsiveSize';
import Button from '@/components/Button';
import ModalPortal from '@/components/ModalPortal';
import CatchUpPanel from './CatchUpPanel';

interface CatchUpButtonProps {
  bookKey: string;
}

const CatchUpButton: React.FC<CatchUpButtonProps> = ({ bookKey }) => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const { setHoveredBookKey } = useReaderStore();
  const iconSize18 = useResponsiveSize(18);
  const [isOpen, setIsOpen] = useState(false);

  const handleClick = () => {
    if (appService?.isMobile) setHoveredBookKey('');
    setIsOpen(true);
  };

  return (
    <>
      <Button
        icon={<Sparkles size={iconSize18} className='text-base-content' />}
        onClick={handleClick}
        label={_('Catch Me Up')}
      />
      {isOpen && (
        <ModalPortal showOverlay={false}>
          <CatchUpPanel bookKey={bookKey} onClose={() => setIsOpen(false)} />
        </ModalPortal>
      )}
    </>
  );
};

export default CatchUpButton;
