import fs from 'fs/promises'
import path from 'path'
import express from 'express'

import {generatePodcastRss} from './generatePodcastRss.js'
import {listMp3Metadata} from './mp3Metadata.js'
import type {Mp3MetadataType} from './mp3Metadata.js'
import {minify} from 'html-minifier'

const app = express()
// eslint-disable-next-line @typescript-eslint/no-unsafe-call
app.use(express.static(path.resolve(import.meta.dirname, './static'), {index: false}))

let cachedHtml = ''

const getMp3Metadata = async () => {
	try {
		await generatePodcastRss()
		const mp3MetadataList: Mp3MetadataType[] = await listMp3Metadata()

		const episodes = mp3MetadataList.map(metadata => {
			const numMatch = metadata.filename.match(/\d+/)
			const num = numMatch ? parseInt(numMatch[0]) : 0
			const year = new Date(metadata.createdAt).getFullYear()
			return {
				title: metadata.title,
				src: `https://cdn.uoc.lv/${metadata.filename}`,
				duration: metadata.duration,
				number: num,
				year
			}
		})

		const episodesJson = JSON.stringify(episodes)
		const template = await fs.readFile(path.resolve(import.meta.dirname, './static/index.html'), 'utf8')

		cachedHtml = minify(
			template.replace(
				/const EPISODES = \/\*__EPISODES__\*\/\[\];/,
				`const EPISODES = ${episodesJson};`
			)
		)
	} catch (error) {
		console.error('Error fetching MP3 metadata:', error)
	}
}

getMp3Metadata()

setInterval(() => void getMp3Metadata(), 1000 * 60 * 30)

const serveHtml = async (_: express.Request, res: express.Response) => {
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
