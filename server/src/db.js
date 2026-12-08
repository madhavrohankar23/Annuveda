import mongoose from 'mongoose'
import { config } from './config.js'
import { models } from './models.js'

export async function connect(uri = config.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 6500, autoIndex: true })
  await Promise.all(models.map(model => model.init()))
}

export const disconnect = () => mongoose.disconnect()
