import React, { useEffect, useRef } from 'react';

export function HairlineFigure() {
  const host = useRef(null);

  useEffect(() => {
    const element = host.current;
    let live = true;
    let handle;
    import('../hairline/yerini-bul.mjs').then(({ mountYeriniBul }) => {
      if (!live) return;
      element.hidden = false;
      handle = mountYeriniBul(element);
    }).catch(() => {
      if (live) element.hidden = true;
    });
    return () => {
      live = false;
      handle?.destroy();
    };
  }, []);

  return <section className="raf-auth-figure" ref={host} aria-hidden="true" />;
}
