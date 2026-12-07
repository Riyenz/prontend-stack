// GSAP for the test compositions, installed once into ~/.cache/prontend/test-gsap: the repo ships none, as a
// real video takes it from its motion kit. Returns the path of gsap.min.js.
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const GSAP_VERSION = '3.12.5'
const GSAP_DIR = join(homedir(), '.cache/prontend/test-gsap')

export function gsapFile() {
  const file = join(GSAP_DIR, 'node_modules/gsap/dist/gsap.min.js')
  if (existsSync(file)) return file
  console.error(`Installing GSAP ${GSAP_VERSION} once into ${GSAP_DIR}`)
  mkdirSync(GSAP_DIR, { recursive: true })
  execSync(`npm init -y && npm i gsap@${GSAP_VERSION}`, { cwd: GSAP_DIR, stdio: ['ignore', 2, 2] })
  return file
}
