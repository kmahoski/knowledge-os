import { expect, type Page } from '@playwright/test'
import { storageName, testPort } from '../lib/identity'

// Only exercise this in the disposable Playwright context. Abort after the
// schema has changed, while both the old store and version can still roll back.
export async function interruptUpgrade(page: Page) {
  expect(new URL(page.url()).origin).toBe('http://127.0.0.1:' + testPort)
  const result = await page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        let changed = false
        const request = indexedDB.open(name, 2)
        request.onblocked = () => reject(new Error('Application did not close its old connection'))
        request.onerror = (event) => {
          event.preventDefault()
          resolve({ changed, error: request.error?.name })
        }
        request.onsuccess = () => {
          request.result.close()
          reject(new Error('Unexpected upgrade commit'))
        }
        request.onupgradeneeded = (event) => {
          try {
            if (event.oldVersion === 1 && request.result.objectStoreNames.contains('records')) {
              request.result.deleteObjectStore('records')
              request.result.createObjectStore('replacement')
              changed = true
            }
          } finally {
            request.transaction!.abort()
          }
        }
      }),
    storageName,
  )
  expect(result).toEqual({ changed: true, error: 'AbortError' })
}
