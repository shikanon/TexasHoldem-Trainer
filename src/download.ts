export function downloadJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.download = filename + '.json'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
