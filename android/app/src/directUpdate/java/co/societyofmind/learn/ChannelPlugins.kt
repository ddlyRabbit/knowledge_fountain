package co.societyofmind.learn

import com.getcapacitor.Plugin

// Plugins only in direct APKs and test builds.
internal val channelPlugins:List<Class<out Plugin>> = listOf(HandwritingNative::class.java)
