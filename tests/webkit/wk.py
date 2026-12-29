# Safari's engine (WebKitGTK) driven by Selenium. See run.sh.
import os, sys, json, time, base64
os.environ.update(DISPLAY=':99', TZ='America/Los_Angeles', WEBKIT_DISABLE_COMPOSITING_MODE='', LIBGL_ALWAYS_SOFTWARE='1', WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS='1', NO_AT_BRIDGE='1', no_proxy='localhost,127.0.0.1', NO_PROXY='localhost,127.0.0.1')
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.common.keys import Keys
URL='http://localhost:4185/'
def start(w=390,h=844):
    o=Options(); o.binary_location='/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; o.add_argument('--automation')
    d=webdriver.WebKitGTK(options=o, service=Service('/usr/bin/WebKitWebDriver'))
    d.set_script_timeout(20); d.set_window_size(w,h); time.sleep(.3)
    iw,ih=d.execute_script('return [innerWidth,innerHeight]'); d.set_window_size(w+(w-iw),h+(h-ih)); time.sleep(.3)
    return d
