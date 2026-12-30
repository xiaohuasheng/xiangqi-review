package com.xhs.xiangqireview;
import org.json.JSONObject;
import java.io.IOException;
class TestUpdates {
    public static void main(String[] args) throws Exception {
        assert Updates.newer("v1.10","1.9");
        assert Updates.newer("v1.4","1.3");
        assert !Updates.newer("v1.4.0","1.4");
        assert !Updates.newer("v1.4","2.0");
        assert !Updates.newer("v1.5-beta","1.4");
        JSONObject data=new JSONObject("{\"tag_name\":\"v1.4\",\"draft\":false,\"prerelease\":false,\"assets\":[{\"name\":\"xiangqi-review.apk\",\"size\":5,\"state\":\"uploaded\",\"browser_download_url\":\""+Updates.url("v1.4")+"\"}]}");
        assert Updates.parse(data).equals("v1.4");
        data.getJSONArray("assets").getJSONObject(0).put("browser_download_url","https://example.org/other.apk");
        try {Updates.parse(data);throw new AssertionError();}catch(IOException expected){}
        System.out.println("版本比较和下载地址校验通过");
        if(args.length>0)System.out.println("线上正式版 "+Updates.latest());
    }
}
