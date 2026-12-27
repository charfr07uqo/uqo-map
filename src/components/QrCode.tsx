/** Code QR qui ouvre une adresse sur le téléphone. */
import { useEffect, useState } from 'react'
import { toDataURL } from 'qrcode'

export function QrCode({ url, label }: { url: string; label: string }) {
  const [image, setImage] = useState('')
  useEffect(() => {
    let active = true
    toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M', color: { dark: '#14212a', light: '#ffffff' } }).then(
      (data) => active && setImage(data),
      () => active && setImage(''),
    )
    return () => {
      active = false
    }
  }, [url])
  return image ? <img className="qr" src={image} alt={label} /> : null
}
