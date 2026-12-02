'use client';

import { useFerma } from '@/components/providers/FermaProvider';

export function useChartTheme() {
  const { theme } = useFerma();
  const isDark = theme === 'dark';

  return {
    isDark,
    palette: isDark
      ? ['#5BC49B', '#399B75', '#E5B24E', '#E07E75', '#5BB8CA', '#9CC5A6']
      : ['#174B3A', '#28785A', '#D9A441', '#C45D54', '#1D5E6B', '#7B8F7E'],
    primary: isDark ? '#399B75' : '#28785A',
    accent: isDark ? '#5BC49B' : '#174B3A',
    warning: isDark ? '#E5B24E' : '#D9A441',
    danger: isDark ? '#E07E75' : '#C45D54',
    gridStroke: isDark ? '#273931' : '#E4DFD2',
    cursorFill: isDark ? 'rgba(91, 196, 155, 0.08)' : 'rgba(23, 75, 58, 0.06)',
    axisTick: {
      fill: isDark ? '#A9BCB2' : '#52635B',
      fontSize: 11,
    },
    tooltipStyle: {
      backgroundColor: isDark ? '#1C2D25' : '#FFFFFF',
      borderColor: isDark ? '#395146' : '#DFD8C8',
      borderRadius: '12px',
      color: isDark ? '#EEF4F0' : '#26332E',
      fontSize: '12px',
      boxShadow: isDark
        ? '0 8px 20px -4px rgba(0,0,0,0.5)'
        : '0 6px 18px -4px rgba(23,75,58,0.14)',
    },
    tooltipItemStyle: {
      color: isDark ? '#EEF4F0' : '#26332E',
      fontWeight: 600,
    },
    tooltipLabelStyle: {
      color: isDark ? '#A9BCB2' : '#52635B',
      marginBottom: '2px',
    },
  };
}
