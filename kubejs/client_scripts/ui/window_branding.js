let Minecraft = Java.loadClass('net.minecraft.client.Minecraft')
let ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
let GLFW = Java.loadClass('org.lwjgl.glfw.GLFW')
let GLFWImage = Java.loadClass('org.lwjgl.glfw.GLFWImage')
let STBImage = Java.loadClass('org.lwjgl.stb.STBImage')
let MemoryUtil = Java.loadClass('org.lwjgl.system.MemoryUtil')

let WINDOW_TITLE = '东方足道屿'
let ICON_RL = new ResourceLocation('skyfootspa', 'textures/gui/window_icon.png')

global.pfWindowBranding = global.pfWindowBranding || {
    iconDone: false,
    iconErrorLogged: false,
    titleErrorLogged: false
}

function applyWindowTitle(window) {
    try {
        window.setTitle(WINDOW_TITLE)
    } catch (e) {
        if (!global.pfWindowBranding.titleErrorLogged) {
            global.pfWindowBranding.titleErrorLogged = true
            console.log('[WINDOW] 设置窗口标题失败: ' + e)
        }
    }
}

function applyWindowIcon(window) {
    if (global.pfWindowBranding.iconDone) return
    let handle = 0
    try {
        handle = window.getWindow()
    } catch (e) {
        return
    }
    if (handle == 0) return

    let stream = null
    let encoded = null
    let x = null
    let y = null
    let comp = null
    let decoded = null
    let images = null
    try {
        stream = Minecraft.getInstance().getResourceManager().open(ICON_RL)
        let bytes = stream.readAllBytes()
        encoded = MemoryUtil.memAlloc(bytes.length)
        encoded.put(bytes)
        encoded.flip()
        x = MemoryUtil.memAllocInt(1)
        y = MemoryUtil.memAllocInt(1)
        comp = MemoryUtil.memAllocInt(1)
        decoded = STBImage.stbi_load_from_memory(encoded, x, y, comp, 4)
        if (decoded == null) return
        let w = x.get(0)
        let h = y.get(0)
        images = GLFWImage.malloc(1)
        images.width(w)
        images.height(h)
        images.pixels(decoded)
        GLFW.glfwSetWindowIcon(handle, images)
        global.pfWindowBranding.iconDone = true
        console.log('[WINDOW] 窗口图标已设置 ' + w + 'x' + h)
    } catch (e) {
        if (!global.pfWindowBranding.iconErrorLogged) {
            global.pfWindowBranding.iconErrorLogged = true
            console.log('[WINDOW] 设置窗口图标失败: ' + e)
        }
    } finally {
        if (stream != null) {
            try { stream.close() } catch (e) {}
        }
        if (images != null) {
            try { images.free() } catch (e) {}
        }
        if (decoded != null) {
            try { STBImage.stbi_image_free(decoded) } catch (e) {}
        }
        if (x != null) MemoryUtil.memFree(x)
        if (y != null) MemoryUtil.memFree(y)
        if (comp != null) MemoryUtil.memFree(comp)
        if (encoded != null) MemoryUtil.memFree(encoded)
    }
}

function applyWindowBranding() {
    let mc = Minecraft.getInstance()
    if (mc == null) return
    let window = mc.getWindow()
    if (window == null) return
    applyWindowTitle(window)
    applyWindowIcon(window)
}

ClientEvents.init(event => applyWindowBranding())
ClientEvents.tick(event => applyWindowBranding())
ClientEvents.loggedIn(event => applyWindowBranding())
ClientEvents.loggedOut(event => applyWindowBranding())