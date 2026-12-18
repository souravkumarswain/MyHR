import React from 'react';

interface BrandLogoProps {
  /** 'dark' blends seamlessly onto #081116 dark headers/sidebars; 'badge' frames onto light or photo backgrounds */
  surface?: 'dark' | 'badge';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'h-7 w-[88px]',
  sm: 'h-9 w-[112px]',
  md: 'h-10 w-[124px]',
  lg: 'h-12 w-[148px]',
};

export const BRAND_LOGO_SRC =
  'src/assets/images/Modern_MyHR_Teal_App_Logo_d6f0c685.png';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  surface = 'dark',
  size = 'md',
  className = '',
}) => {
  const cropEl = (
    <span className={`brand-logo-lockup shrink-0 ${SIZE_CLASSES[size]}`}>
      <img
        src={BRAND_LOGO_SRC}
        alt="MyHR"
        draggable={false}
        className="brand-logo-lockup-img"
      />
    </span>
  );

  if (surface === 'badge') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-[#081116] border border-teal-500/20 px-2.5 py-1 shadow-xs shrink-0 ${className}`}
      >
        {cropEl}
      </span>
    );
  }

  return <span className={`inline-flex items-center shrink-0 ${className}`}>{cropEl}</span>;
};
