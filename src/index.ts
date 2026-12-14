import fs from 'fs/promises'
import path from 'path'
import express from 'express'
import compression from 'compression'

import {generatePodcastRss} from './generatePodcastRss.js'
import {listMp3Metadata} from './mp3Metadata.js'
import type {Mp3MetadataType} from './mp3Metadata.js'
import {minify} from 'html-minifier-terser'

const app = express()
app.disable('x-powered-by')
app.use(compression())
// eslint-disable-next-line @typescript-eslint/no-unsafe-call
app.use(express.static(path.resolve(import.meta.dirname, './static'), {
	index: false,
	maxAge: '1h',
}))

let cachedHtml = ''

const getMp3Metadata = async () => {
	try {
		await generatePodcastRss()
		const mp3MetadataList: Mp3MetadataType[] = await listMp3Metadata()

		const episodes = mp3MetadataList.map(metadata => {
			const numMatch = metadata.filename.match(/\d+/)
			const num = numMatch ? parseInt(numMatch[0]) : 0
			return {
				title: metadata.title,
				src: `https://cdn.uoc.lv/${metadata.filename}`,
				duration: metadata.duration,
				number: num,
			}
		})

		const episodesJson = JSON.stringify(episodes)
		const totalEpisodes = episodes.length
		const totalHours = Math.round(episodes.reduce((s, e) => s + e.duration, 0) / 3600)

		const now = new Date()
		const start = new Date('2011-06-12')
		let years = now.getFullYear() - start.getFullYear()
		let months = now.getMonth() - start.getMonth()
		if (months < 0) { years--; months += 12 }
		const uptimeText = `${String(years).padStart(2, '0')} GADI · ${String(months).padStart(2, '0')} MĒN.`

		const startYear = start.getFullYear()
		const toRoman = (n: number): string => {
			const vals = [1000,900,500,400,100,90,50,40,10,9,5,4,1]
			const syms = ['M','CM','D','CD','C','XC','L','XL','X','IX','V','IV','I']
			let r = ''
			for (let i = 0; i < vals.length; i++)
				while (n >= vals[i]!) { r += syms[i]; n -= vals[i]! }
			return r
		}
		const sinceYearHtml = `${startYear}<span class="unit">${toRoman(startYear)}</span>`

		const template = await fs.readFile(path.resolve(import.meta.dirname, './static/index.html'), 'utf8')

		cachedHtml = await minify(
			template
				.replace(
					/const EPISODES = \/\*__EPISODES__\*\/\[\];/,
					`const EPISODES = ${episodesJson};`
				)
				.replace('— GADI · — MĒN.', uptimeText)
				.replace('—<span class="unit">—</span>', sinceYearHtml)
				.replace('Kopš MMXI', `Kopš ${toRoman(startYear)}`)
				.replace('__SINCE__', String(startYear))
				.replace('__NOW__', String(now.getFullYear()))
				.replace('__TOTAL_EPISODES__', String(totalEpisodes))
				.replace('__TOTAL_HOURS__', `~${totalHours}`)
		)
	} catch (error) {
		console.error('Error fetching MP3 metadata:', error)
	}
}

getMp3Metadata()

setInterval(() => void getMp3Metadata(), 1000 * 60 * 30)

const serveHtml = async (_: express.Request, res: express.Response) => {
	res.set('Cache-Control', 'no-cache')
	if (cachedHtml) {
		res.send(cachedHtml)
	} else {
		try {
			const html = await fs.readFile(path.resolve(import.meta.dirname, './static/index.html'), 'utf8')
			res.send(html)
		} catch (error) {
			console.error('Error reading index.html:', error)
			res.status(500).send('Internal Server Error')
		}
	}
}

app.get('/', serveHtml)
app.get('/uoc.lv-podkasts-:episodeNumber', serveHtml)

const port = parseInt(process.env.PORT || '80')
app.listen(port, () => console.log(`Server running at http://localhost:${port}/`))
