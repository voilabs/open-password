      const theme = new URLSearchParams(location.search).get('theme') || 'dark';
      if (theme === 'light') document.body.classList.add('light');
      const cards = [
        ['fill · 1 hesap', 'mode=fill&n=1'],
        ['fill · 2 hesap', 'mode=fill'],
        ['fill · kilitli', 'mode=fill&v=locked'],
        ['save', 'mode=save'],
        ['save · güncelle', 'mode=save&u=1'],
        ['save · hesap seç', 'mode=save&acc=1'],
        ['save · kilitli', 'mode=save&v=locked'],
        ['otp', 'mode=otp'],
        ['otp · kilitli', 'mode=otp&v=locked'],
        ['passkey · giriş', 'mode=passkey'],
        ['passkey · kaydet', 'mode=passkey&pk=create'],
        ['passkey · hesap seç', 'mode=passkey&pk=create&acc=1'],
        ['passkey · kilitli', 'mode=passkey&v=locked'],
        ['generate', 'mode=generate'],
      ];
      for (const [label, qs] of cards) {
        const wrap = document.createElement('div');
        wrap.innerHTML = `<div style="margin:0 0 4px 12px">${label}</div>`;
        const f = document.createElement('iframe');
        f.src = `/dev/card.html?${qs}&cs=light&theme=${theme}`;
        wrap.appendChild(f);
        document.body.appendChild(wrap);
      }
      // Kartlar yüksekliklerini postMessage ile bildirir
      window.addEventListener('message', (e) => {
        if (e.data?.op !== 'op:resize') return;
        for (const f of document.querySelectorAll('iframe')) if (f.contentWindow === e.source) f.style.height = `${e.data.height}px`;
      });
